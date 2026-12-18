// The hero is one raymarched scene: a golden-hour plain where the name
// stands as extruded stone. The letters come from a signed distance field
// of the typeset text, so they keep the site's typeface at any size.
(() => {
    const stage = document.querySelector(".stage");
    const canvas = stage.querySelector("#scene");
    const hint = stage.querySelector(".sun-hint");
    const dialogs = [...document.querySelectorAll("dialog")];
    const gl = canvas.getContext("webgl2", {
        alpha: false, antialias: false, depth: false, stencil: false,
        powerPreference: "high-performance",
    });

    function showStill() {
        stage.classList.remove("live");
        stage.classList.add("fallback");
        const still = stage.querySelector(".stage-still");
        if (still && !still.src) still.src = still.dataset.src;
    }
    if (!gl) return showStill();

    const vertex = `#version 300 es
    void main() {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(p * 2. - 1., 0., 1.);
    }`;

    const fragment = `#version 300 es
    precision highp float;
    uniform vec2 res;
    uniform vec3 camPos, camFwd, camRight, camUp;
    uniform vec4 lens;      // tan x, tan y, shift x, shift y
    uniform vec3 sun;       // unit vector towards the sun
    uniform float time;     // drives clouds
    uniform float rise;     // seconds into the opening
    uniform vec4 rect;      // distance field in world units: left, top, width, height
    uniform vec4 box;       // letters: left, right, top, thickness
    uniform vec4 pulse;     // ripple: x, z, age, strength
    uniform vec4 birds[6];  // screen position, size, wing angle
    uniform sampler2D field;
    out vec4 color;

    const vec3 INK = vec3(.11, .108, .095);
    const vec3 VERMILION = vec3(.976, .325, .149);
    const vec3 SAND = vec3(.95, .855, .72);
    const vec3 SANDSTONE = vec3(.72, .34, .22);
    const vec3 MARBLE = vec3(.97, .955, .93);

    float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }

    // Each letter climbs out of the ground in reading order.
    float lift(float x) {
        float k = clamp((rise - .3 - .7 * (x - box.x) / (box.y - box.x)) / 1.9, 0., 1.);
        k = 1. - (1. - k) * (1. - k) * (1. - k);
        return mix(-box.z - .3, -.05, k);
    }

    float letters(vec3 p) {
        vec3 q = vec3(p.x, p.y - lift(p.x), p.z);
        vec3 b = abs(q - vec3((box.x + box.y) * .5, box.z * .5, 0.))
               - vec3((box.y - box.x) * .5 + .06, box.z * .5 + .06, box.w * .5);
        float outer = length(max(b, 0.)) + min(max(b.x, max(b.y, b.z)), 0.);
        if (outer > .25) return outer;
        vec2 lo = vec2(rect.x, rect.y - rect.w);
        vec2 c = clamp(q.xy, lo, lo + rect.zw);
        float d = textureLod(field, vec2((c.x - rect.x) / rect.z, (rect.y - c.y) / rect.w), 0.).r
                + length(q.xy - c);
        vec2 w = vec2(d, abs(q.z) - box.w * .5);
        return (min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .014) * .85;
    }

    float ground(vec2 p) {
        float h = .09 * sin(p.x * .55 + 1.7 * sin(p.y * .35)) * sin(p.y * .62 + .8 * sin(p.x * .3))
                + .08 * noise(p * .45) - .04;
        float reach = p.y + .2 * abs(p.x);
        if (reach > 22.) {
            float ridge = 1. - abs(2. * noise(p * vec2(.045, .07) + 3.1) - 1.);
            h += smoothstep(22., 75., reach) * (.6 + ridge * ridge * 3.4 + 1.4 * noise(p * .14));
        }
        if (pulse.w > 0.) {
            float d = length(p - pulse.xy);
            float front = d - pulse.z * 2.3;
            h += pulse.w * .075 * sin(d * 7. - pulse.z * 15.) * exp(-front * front * 1.6) * exp(-pulse.z * 1.1);
        }
        return h;
    }
    float relief(vec2 p) {
        return ground(p) + .014 * noise(p * 2.3) + .0032 * sin(dot(p, vec2(6.5, 12.5)) + 3. * noise(p * .9));
    }

    float march(vec3 ro, vec3 rd, out float material) {
        float t = .05, before = t;
        material = -1.;
        float reach = rd.y < -.01 ? .55 / -rd.y : 6.;
        // Precision loosens with distance: far terrain sits deep in haze.
        for (int i = 0; i < 130; i++) {
            vec3 p = ro + rd * t;
            float g = p.y - ground(p.xz);
            if (g < .0025 * t) {
                // Overshot the terrain. Bisect back to its surface.
                float a = before, b = t;
                for (int j = 0; j < 6; j++) {
                    float m = (a + b) * .5;
                    vec3 s = ro + rd * m;
                    if (s.y - ground(s.xz) < 0.) b = m; else a = m;
                }
                material = 0.;
                return b;
            }
            float l = letters(p);
            if (l < .0006 * t + .0004) { material = 1.; return t; }
            before = t;
            // The letters always take their exact distance; only the
            // terrain step gets a floor that grows with distance.
            t += min(l, max(min(g * clamp(reach, .5, 3.), 1.5 + .035 * t), .005 * t));
            if (t > 170. || (p.y > 5.6 && rd.y > 0.)) break;
        }
        return t;
    }

    // Only the letters cast shadows; the dunes are shaded by their slope.
    // Rays that miss the letters' bounds skip the march entirely.
    float shadow(vec3 ro, vec3 rd) {
        vec3 lo = vec3(box.x - .1, -.3, -box.w * .5 - .1), hi = vec3(box.y + .1, box.z + .1, box.w * .5 + .1);
        vec3 inv = 1. / (sign(rd) * max(abs(rd), vec3(1e-5)));
        vec3 a = (lo - ro) * inv, b = (hi - ro) * inv;
        vec3 near = min(a, b), far = max(a, b);
        float enter = max(max(near.x, near.y), max(near.z, .02));
        float leave = min(min(far.x, far.y), far.z);
        if (leave < enter) return 1.;
        float r = 1., t = enter;
        for (int i = 0; i < 40; i++) {
            float h = letters(ro + rd * t);
            r = min(r, 22. * h / t);
            t += clamp(h, .02, .5);
            if (r < .01 || t > leave) break;
        }
        return smoothstep(0., 1., r);
    }

    vec3 letterNormal(vec3 p) {
        vec2 e = vec2(.0025, -.0025);
        return normalize(e.xyy * letters(p + e.xyy) + e.yyx * letters(p + e.yyx)
                       + e.yxy * letters(p + e.yxy) + e.xxx * letters(p + e.xxx));
    }
    vec3 groundNormal(vec2 p, float h) {
        float e = .012;
        return normalize(vec3(h - relief(p + vec2(e, 0)), e, h - relief(p + vec2(0, e))));
    }

    // Engraved line coverage. Lines thicken where the surface is dark and
    // merge into an even tone once they are closer than a pixel apart.
    float iso(float s, float px) {
        float w = fwidth(s);
        float d = abs(fract(s - .5) - .5) / max(w, 1e-5);
        float c = clamp(px * .5 - d + .5, 0., 1.);
        return mix(c, min(px * w, 1.) * .8, smoothstep(.3, .9, w));
    }

    vec3 skyColor(vec3 rd, float day) {
        vec3 zenith = mix(vec3(.925, .918, .915), vec3(.968, .964, .952), day);
        vec3 horizon = mix(vec3(.99, .72, .57), vec3(.985, .9, .81), day);
        float y = max(rd.y, 0.);
        vec3 c = mix(horizon, zenith, smoothstep(0., .42, pow(y, .62)));
        float s = max(dot(rd, sun), 0.);
        c += vec3(1., .48, .22) * (pow(s, 4.) * .2 + pow(s, 40.) * .35) * (1.3 - day);
        return c;
    }

    vec3 shade(vec3 p, vec3 rd, float material, float day, float t) {
        // A photographer exposes for golden hour, so a low sun still reads
        // as bright, warm light instead of a dim grazing one.
        float up = smoothstep(-.04, .05, sun.y);
        vec3 sunLight = mix(vec3(1., .6, .36), vec3(1., .93, .84), day) * up * (1. + 1.7 * (1. - day));
        vec3 skyLight = mix(vec3(.47, .5, .68), vec3(.6, .64, .74), day);
        vec3 n, albedo;
        float level, ao = 1., band = 0.;
        bool stone = material > .5;
        if (stone) {
            n = letterNormal(p);
            level = p.y - lift(p.x);
            float row = mod(level, 1.25);
            float fw = max(fwidth(row), 1e-4);
            band = (clamp((row - .32) / fw + .5, 0., 1.) - clamp((row - .37) / fw + .5, 0., 1.)) * step(fw, .2);
            float grain = noise(vec2(p.x * 3. + p.z * 3., level * 40.));
            albedo = mix(SANDSTONE * (.92 + .16 * grain), MARBLE, band);
            ao = mix(.62, 1., smoothstep(0., .45, p.y - ground(p.xz)));
        } else {
            float base = ground(p.xz) + .014 * noise(p.xz * 2.3);
            n = groundNormal(p.xz, base + .0032 * sin(dot(p.xz, vec2(6.5, 12.5)) + 3. * noise(p.xz * .9)));
            level = base;
            albedo = SAND;
            ao = mix(.55, 1., smoothstep(0., .3, letters(p)));
        }
        float diffuse = max(dot(n, sun), 0.);
        float lit = diffuse > 0. ? shadow(p + n * .006, sun) : 0.;
        vec2 drift = p.xz * .085 + vec2(time * .045, time * .018);
        float cloud = 1. - .5 * smoothstep(.42, .78, noise(drift) * .65 + noise(drift * 2.7) * .35);
        float direct = diffuse * lit * cloud;
        vec3 light = skyLight * (.6 + .4 * n.y) * ao + sunLight * direct;
        if (stone) light += sunLight * .14 * (1. - abs(n.y)) * up;
        vec3 col = albedo * light;
        if (stone) col += MARBLE * band * .32;
        col = 1. - exp(-col * 1.45);
        // Silhouette edges catch the light behind them. Sand only gets a
        // faint sheen towards the sun.
        float toward = pow(max(dot(rd, sun), 0.), 3.);
        float rim = stone ? pow(clamp(1. + dot(n, rd), 0., 1.), 4.) * .4 : .035;
        col += sunLight * rim * toward;

        float dark = clamp(1.05 - dot(col, vec3(.299, .587, .114)), 0., 1.);
        float fade = exp(-max(t - 7., 0.) * .04);
        float ink;
        if (stone) {
            // Uneven bedding planes, thicker where the rock is in shade.
            float wall = 1. - smoothstep(.5, .85, abs(n.y));
            ink = iso(level * 7. + .4 * sin(level * 5.3), mix(.6, 1.6, dark)) * wall * .42 * (1. - band)
                * smoothstep(.12, .5, dark) * (1. - direct);
            col = mix(col, col * vec3(.42, .3, .28), clamp(ink * fade, 0., .9));
        } else {
            ink = iso(level * 52., mix(.5, 1.4, dark)) * .4 + iso(level * 10.4, 1.2) * .18;
            col = mix(col, INK, clamp(ink * fade, 0., .9));
        }
        if (!stone && pulse.w > 0.) {
            float front = length(p.xz - pulse.xy) - pulse.z * 2.3;
            col = mix(col, VERMILION, exp(-front * front * 10.) * exp(-pulse.z * 1.4) * .75 * pulse.w);
        }
        return col;
    }

    float segment(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
    }
    // A loose flock, drawn as two-stroke ink marks like the contour lines.
    float flock(vec2 q) {
        float aspect = res.x / res.y, ink = 0.;
        for (int i = 0; i < 6; i++) {
            vec4 b = birds[i];
            vec2 p = (q - b.xy) * vec2(aspect, 1.) / b.z;
            if (abs(p.x) > 1.6 || abs(p.y) > 1.6) continue;
            // Gull silhouette: each wing rises to a bent wrist, then sweeps
            // out to the tip. The wing angle lifts both joints together.
            p.x = abs(p.x);
            vec2 body = vec2(0., -.06), wrist = vec2(.42, .18 + .42 * b.w), tip = vec2(1., -.02 + .5 * b.w);
            float d = min(segment(p, body, wrist), segment(p, wrist, tip));
            float px = 2. / res.y / b.z;
            float stroke = .085 - .035 * smoothstep(.2, 1., length(p));
            ink = max(ink, 1. - smoothstep(stroke, stroke + px * 1.2, d));
        }
        return ink;
    }

    void main() {
        vec2 q = gl_FragCoord.xy / res * 2. - 1.;
        vec3 rd = normalize(camFwd + camRight * (q.x - lens.z) * lens.x + camUp * (q.y - lens.w) * lens.y);
        float day = smoothstep(0., .5, asin(clamp(sun.y, -1., 1.)));
        vec3 sky = skyColor(rd, day);
        float material;
        float t = march(camPos, rd, material);
        vec3 col;
        if (material < 0. && rd.y < 0.) {
            // Grazing rays that outrun the march are distant ground in haze.
            col = skyColor(normalize(vec3(rd.x, .015, rd.z)), day);
        } else if (material < 0.) {
            col = sky;
            float c = dot(rd, sun);
            float aa = fwidth(c) * .8 + 1e-6;
            float disk = smoothstep(cos(.074) - aa, cos(.074) + aa, c);
            vec3 face = mix(VERMILION * vec3(.9, .82, .8), vec3(1., .5, .24), smoothstep(-.07, .07, dot(rd - sun, camUp)));
            col = mix(col, face * (.95 + .08 * hash(floor(gl_FragCoord.xy))), disk);
        } else {
            col = shade(camPos + rd * t, rd, material, day, t);
            float haze = 1. - exp(-max(t - 6., 0.) * .017);
            col = mix(col, skyColor(normalize(vec3(rd.x, .015, rd.z)), day), haze);
        }
        col = mix(col, INK * 1.4, flock(q) * .85);
        col += (hash(gl_FragCoord.xy * 1.37) - .5) * .028;
        color = vec4(col, 1.);
    }`;

    function compile(type, text) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        return shader;
    }
    const program = gl.createProgram();
    try {
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch (error) {
        console.warn("Showing the still landscape", error);
        return showStill();
    }
    gl.useProgram(program);
    const u = {};
    for (const name of ["res", "camPos", "camFwd", "camRight", "camUp", "lens", "sun", "time",
        "rise", "rect", "box", "pulse", "birds", "field"]) {
        u[name] = gl.getUniformLocation(program, name);
    }
    gl.bindVertexArray(gl.createVertexArray());
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u.field, 0);

    // Felzenszwalb and Huttenlocher's linear-time distance transform, with
    // the anti-aliased edge seeded as in Mapbox's TinySDF.
    function transform1d(f, d, v, z, n) {
        v[0] = 0; z[0] = -1e20; z[1] = 1e20;
        for (let q = 1, k = 0; q < n; q++) {
            let s;
            do {
                const r = v[k];
                s = (f[q] - f[r] + q * q - r * r) / (2 * (q - r));
            } while (s <= z[k] && --k > -1);
            k++;
            v[k] = q; z[k] = s; z[k + 1] = 1e20;
        }
        for (let q = 0, k = 0; q < n; q++) {
            while (z[k + 1] < q) k++;
            d[q] = (q - v[k]) ** 2 + f[v[k]];
        }
    }
    function transform(grid, w, h) {
        const n = Math.max(w, h);
        const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n);
        for (let x = 0; x < w; x++) {
            for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
            transform1d(f, d, v, z, h);
            for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
        }
        for (let y = 0; y < h; y++) {
            const row = y * w;
            for (let x = 0; x < w; x++) f[x] = grid[row + x];
            transform1d(f, d, v, z, w);
            for (let x = 0; x < w; x++) grid[row + x] = d[x];
        }
    }

    const scene = { rect: [0, 0, 1, 1], box: [0, 1, 1, .5], lines: 0 };
    // Spacing widens along a single line to undo the camera's perspective,
    // so the far letters read as clearly as the near ones.
    function typeset(lines, spread = 0) {
        const size = lines.length > 1 ? 200 : 180;
        const font = `700 ${size}px "Instrument Sans", "Segoe UI", sans-serif`;
        const sheet = document.createElement("canvas");
        let pen = sheet.getContext("2d", { willReadFrequently: true });
        pen.font = font;
        const cap = pen.measureText("H").actualBoundingBoxAscent;
        const pitch = 1.25 * cap, over = .05 * cap;
        const track = (i, n) => (.16 + spread * i / Math.max(1, n - 1)) * cap;
        const advance = ch => ch === " " ? .5 * cap : pen.measureText(ch).width;
        const widths = lines.map(line => [...line].reduce((sum, ch, i, all) => sum + advance(ch) + (i ? track(i, all.length) : 0), 0));
        const longest = Math.max(...widths);
        const pad = Math.ceil(.42 * cap);
        const w = Math.ceil(longest + 2 * pad);
        const h = Math.ceil(cap + over + (lines.length - 1) * pitch + 2 * pad);
        sheet.width = w;
        sheet.height = h;
        pen = sheet.getContext("2d", { willReadFrequently: true });
        pen.font = font;
        pen.fillStyle = "#000";
        lines.forEach((line, row) => {
            let x = pad + (longest - widths[row]) / 2;
            const y = pad + over + cap + row * pitch;
            [...line].forEach((ch, i, all) => {
                if (i) x += track(i, all.length);
                if (ch !== " ") pen.fillText(ch, x, y);
                x += advance(ch);
            });
        });
        const pixels = pen.getImageData(0, 0, w, h).data;
        const outer = new Float64Array(w * h), inner = new Float64Array(w * h);
        for (let i = 0; i < w * h; i++) {
            const a = pixels[i * 4 + 3] / 255;
            outer[i] = a === 1 ? 0 : a === 0 ? 1e20 : Math.max(0, .5 - a) ** 2;
            inner[i] = a === 1 ? 1e20 : a === 0 ? 0 : Math.max(0, a - .5) ** 2;
        }
        transform(outer, w, h);
        transform(inner, w, h);
        const field = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) field[i] = (Math.sqrt(outer[i]) - Math.sqrt(inner[i])) / cap;
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, field);
        const baseline = pad + over + cap + (lines.length - 1) * pitch;
        scene.rect = [-w / 2 / cap, baseline / cap, w / cap, h / cap];
        const half = longest / 2 / cap;
        scene.box = [-half, half, (cap + over + (lines.length - 1) * pitch) / cap, lines.length > 1 ? .5 : .42];
        scene.lines = lines.length;
        gl.uniform4fv(u.rect, scene.rect);
        gl.uniform4fv(u.box, scene.box);
    }

    // Camera. The lens is shifted rather than tilted, so the monoliths stay
    // upright and the horizon can sit wherever the composition needs it.
    const view = { pos: [0, 0, 0], fwd: [0, 0, 1], right: [1, 0, 0], tanX: .5, tanY: .3, shift: [0, 0] };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    function compose(width, height) {
        const aspect = width / height;
        const tall = aspect < 1.12;
        const lines = tall ? ["ZAIN", "NAWAZ"] : ["ZAIN NAWAZ"];
        if (scene.lines !== lines.length) typeset(lines, tall ? .06 : .3);
        const yaw = tall ? -.3 : -.44;
        const eye = tall ? .8 : .66;
        view.tanY = tall ? Math.tan(.6) : Math.tan(.6) / aspect;
        view.tanX = view.tanY * aspect;
        view.fwd = [-Math.sin(yaw), 0, Math.cos(yaw)];
        view.right = [Math.cos(yaw), 0, Math.sin(yaw)];
        const [left, right, top, thick] = scene.box;
        const corners = [];
        for (const x of [left, right]) for (const y of [-.05, top - .05]) for (const z of [-thick / 2, thick / 2]) corners.push([x, y, z]);
        const measure = distance => {
            const pos = [distance * Math.sin(yaw), eye, -distance * Math.cos(yaw)];
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const c of corners) {
                const v = [c[0] - pos[0], c[1] - pos[1], c[2] - pos[2]];
                const depth = dot(v, view.fwd);
                const x = dot(v, view.right) / (depth * view.tanX);
                const y = v[1] / (depth * view.tanY);
                minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                minY = Math.min(minY, y); maxY = Math.max(maxY, y);
            }
            return { pos, minX, maxX, minY, maxY };
        };
        const solve = span => {
            let near = 1.5, far = 80;
            for (let i = 0; i < 40; i++) {
                const mid = (near + far) / 2;
                const m = measure(mid);
                if (m.maxX - m.minX > span) near = mid; else far = mid;
            }
            return { ...measure(far), distance: far };
        };
        // Fit the name into the band between the navigation and the copy,
        // shrinking it on short screens rather than letting them overlap.
        const masthead = stage.querySelector(".masthead"), role = stage.querySelector(".role");
        const ceiling = 1 - 2 * (masthead.offsetTop + masthead.offsetHeight + 14) / height;
        const floor = 1 - 2 * (role.offsetTop - 18) / height;
        let span = tall ? 1.74 : 1.6, fit = solve(span);
        while (fit.maxY - fit.minY > (ceiling - floor) * .94 && span > .9) fit = solve(span -= .06);
        view.distance = fit.distance;
        view.eye = eye;
        view.yaw = yaw;
        const low = floor - fit.minY, high = ceiling - fit.maxY;
        const shiftY = low > high ? (low + high) / 2 : clamp(tall ? .02 : .06, low, high);
        view.shift = [(tall ? 0 : -.02) - (fit.minX + fit.maxX) / 2, shiftY];
        view.ceiling = ceiling;
        // Park the sun above the letters, clear of the navigation.
        const radius = Math.tan(.074) / view.tanY;
        home = [tall ? .3 : .22, Math.min(shiftY + (tall ? .34 : .3), ceiling - radius - .03)];
    }

    // The sun follows a point on screen: cast a ray through it.
    function towards(x, y) {
        const horizon = view.shift[1];
        const lift = Math.max(y - horizon, -.4);
        const d = [
            view.fwd[0] + view.right[0] * (x - view.shift[0]) * view.tanX,
            lift * view.tanY,
            view.fwd[2] + view.right[2] * (x - view.shift[0]) * view.tanX,
        ];
        const length = Math.hypot(...d);
        return d.map(n => n / length);
    }

    const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
    const ease = n => n < .5 ? 4 * n * n * n : 1 - (-2 * n + 2) ** 3 / 2;
    let home = [-.6, .5];
    let aim = null, glow = [0, 0], width = 0, height = 0, scale = 1, quality = 1;
    let pulse = [0, 0, 9, 0], clock = 0, opening = 0, scroll = 0;
    let visible = true, frame = 0, last = 0, slow = 0, frames = 0, ready = false;

    function fitBuffer() {
        // Cap the pixel count: every pixel runs a full raymarch.
        scale = quality * clamp(Math.sqrt(1.2e6 / (width * height)), .4, Math.min(devicePixelRatio || 1, 1.5));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        gl.viewport(0, 0, canvas.width, canvas.height);
    }
    function resize() {
        const box = canvas.getBoundingClientRect();
        if (!ready || !box.width || !box.height) return;
        width = box.width;
        height = box.height;
        fitBuffer();
        compose(width, height);
        if (!aim) glow = [...home];
        request();
    }

    function draw(now) {
        frame = 0;
        if (!visible || document.hidden || dialogs.some(d => d.open)) { last = 0; return; }
        const dt = last ? Math.min(.05, (now - last) / 1000) : 0;
        last = now;
        const moving = motion.enabled;
        if (moving) {
            clock += dt;
            opening += dt;
        } else opening = 99;

        // Opening: the sun climbs from below the horizon as the letters rise.
        let target = aim || home;
        const dawn = clamp((opening - .1) / 3.4, 0, 1);
        if (dawn < 1 && !aim) target = [home[0] + .18 * (1 - ease(dawn)), view.shift[1] - .32 + (home[1] - view.shift[1] + .32) * ease(dawn)];
        const follow = moving ? 1 - Math.exp(-dt * (dawn < 1 && !aim ? 30 : 4.2)) : 1;
        glow[0] += (target[0] - glow[0]) * follow;
        glow[1] += (target[1] - glow[1]) * follow;
        if (moving && !aim && dawn === 1) {
            glow[0] += .0016 * Math.sin(clock * .21);
            glow[1] += .0011 * Math.cos(clock * .17);
        }

        const settle = moving ? 1 - ease(clamp(opening / 3.6, 0, 1)) : 0;
        const fly = moving ? ease(scroll) : 0;
        const distance = view.distance * (1 - .08 * settle - .5 * fly);
        const pitch = -.42 * fly;
        const fwd = [view.fwd[0] * Math.cos(pitch), Math.sin(pitch), view.fwd[2] * Math.cos(pitch)];
        const up = [-view.fwd[0] * Math.sin(pitch), Math.cos(pitch), -view.fwd[2] * Math.sin(pitch)];
        const pos = [
            distance * Math.sin(view.yaw),
            view.eye - .12 * settle + 1.9 * fly,
            -distance * Math.cos(view.yaw),
        ];
        view.pos = pos;
        view.fwdNow = fwd;
        view.upNow = up;

        if (pulse[3] > 0) {
            pulse[2] += moving ? dt : 9;
            if (pulse[2] > 4) pulse[3] = 0;
        }

        gl.uniform2f(u.res, canvas.width, canvas.height);
        gl.uniform3fv(u.camPos, pos);
        gl.uniform3fv(u.camFwd, fwd);
        gl.uniform3fv(u.camRight, view.right);
        gl.uniform3fv(u.camUp, up);
        gl.uniform4f(u.lens, view.tanX, view.tanY, view.shift[0], view.shift[1]);
        gl.uniform3fv(u.sun, towards(glow[0], glow[1]));
        gl.uniform1f(u.time, clock);
        gl.uniform1f(u.rise, moving ? opening : 99);
        gl.uniform4fv(u.pulse, pulse);
        gl.uniform4fv(u.birds, flight(clock, pos[1] - view.eye));
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Keep the frame rate up on slower GPUs by rendering fewer pixels.
        if (moving && dt) {
            slow = slow * .9 + (dt > .026 ? .1 : 0);
            if (++frames > 40 && slow > .6 && quality > .45) {
                quality *= .82;
                frames = 0;
                slow = 0;
                fitBuffer();
            }
        }
        const settling = Math.abs(target[0] - glow[0]) + Math.abs(target[1] - glow[1]) > .001;
        if (moving || settling || pulse[3] > 0) request();
    }
    // The flock crosses the sky in about a minute, gliding between bursts
    // of wingbeats. Each bird keeps its own place in a loose echelon.
    const wings = new Float32Array(24);
    function flight(time, climb) {
        const lap = (time + 14) / 62 % 1;
        const tall = width < height * 1.12;
        for (let i = 0; i < 6; i++) {
            const lag = i * .045 + .012 * Math.sin(i * 7.1);
            const x = 1.25 - (lap + lag) * 2.6 * (tall ? 1.25 : 1);
            const y = view.shift[1] + (tall ? .46 : .5) + .05 * Math.sin(lap * 9 + i) + i * .028 * (i % 2 ? -1 : 1) - climb * .4;
            const beat = Math.sin(time * 11 + i * 2.3) * Math.max(0, Math.sin(time * 1.3 + i * .9));
            wings.set([x, Math.min(y, view.ceiling - .05), (tall ? .03 : .021) * (1 - .06 * i), .25 + .55 * beat], i * 4);
        }
        return wings;
    }
    function request() {
        if (!frame && ready && visible && !document.hidden && !gl.isContextLost()) frame = requestAnimationFrame(draw);
    }

    function point(event) {
        const box = canvas.getBoundingClientRect();
        return [(event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2];
    }
    function setSun(x, y) {
        const horizon = view.shift[1];
        aim = [clamp(x, -1.1, 1.1), clamp(y, horizon - .12, Math.min(.86, horizon + 1.25))];
        stage.classList.add("touched");
        request();
    }
    stage.addEventListener("pointermove", event => {
        if (event.pointerType === "mouse") setSun(...point(event));
        else if (press && event.pointerId === press.id) {
            press.moved ||= Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8;
            if (press.moved) setSun(...point(event));
        }
    });
    let press = null;
    canvas.addEventListener("pointerdown", event => {
        if (event.isPrimary) press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    });
    canvas.addEventListener("pointercancel", () => { press = null; });
    canvas.addEventListener("pointerup", event => {
        if (!press || press.id !== event.pointerId) return;
        const tap = !press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 8;
        press = null;
        if (!tap) return;
        // A tap on the land sends a ripple through it. A tap on the sky
        // moves the sun there, which is how touch screens set the light.
        const [x, y] = point(event);
        const fwd = view.fwdNow || view.fwd, up = view.upNow || [0, 1, 0];
        const d = [0, 1, 2].map(i => fwd[i] + view.right[i] * (x - view.shift[0]) * view.tanX + up[i] * (y - view.shift[1]) * view.tanY);
        if (d[1] < -.002) {
            const t = -view.pos[1] / d[1];
            pulse = [view.pos[0] + d[0] * t, view.pos[2] + d[2] * t, 0, 1];
            stage.classList.add("touched");
            request();
        } else setSun(x, y);
    });

    function readScroll() {
        const box = stage.getBoundingClientRect();
        const next = clamp(-box.top / box.height, 0, 1);
        if (next !== scroll) {
            scroll = next;
            request();
        }
    }
    window.addEventListener("scroll", readScroll, { passive: true });
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        last = 0;
        if (visible) request();
        else if (frame) { cancelAnimationFrame(frame); frame = 0; }
    }).observe(stage);
    document.addEventListener("visibilitychange", () => { last = 0; request(); });
    for (const dialog of dialogs) dialog.addEventListener("close", request);
    window.addEventListener("motionchange", () => { last = 0; request(); });
    canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); showStill(); });
    const watch = new ResizeObserver(resize);
    watch.observe(canvas);
    watch.observe(stage.querySelector(".stage-copy"));
    if (hint) {
        const coarse = matchMedia("(pointer: coarse)").matches;
        hint.querySelector("span").textContent = coarse ? "Tap the sky to move the sun" : "The sun follows your pointer";
    }

    const fontReady = document.fonts ? Promise.all([
        document.fonts.load('700 180px "Instrument Sans"'),
        document.fonts.load('italic 48px "Instrument Serif"'),
    ]).catch(() => {}) : Promise.resolve();
    Promise.race([fontReady, new Promise(done => setTimeout(done, 2500))]).then(() => {
        ready = true;
        resize();
        readScroll();
        stage.classList.add("live");
        last = 0;
        request();
    });
})();
