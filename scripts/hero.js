// The hero is one sheet of engraved lines, drawn in a single fragment shader.
// The heading is measured from the page and turned into a distance field, so
// the lines bend around the letters wherever the layout puts them.
(async () => {
    const hero = document.querySelector(".hero");
    const canvas = document.querySelector("#engraving");
    const words = [...document.querySelectorAll("h1 span")];
    const intro = document.querySelector(".intro");
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    if (matchMedia("(forced-colors: active)").matches) return;
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return;

    const vertex = `#version 300 es
    void main() {
        vec2 p = vec2(gl_VertexID << 1 & 2, gl_VertexID & 2);
        gl_Position = vec4(p * 2. - 1., 0, 1);
    }`;
    const fragment = `#version 300 es
    precision highp float;
    uniform sampler2D field, letters;
    uniform vec2 size, pointer;
    uniform vec4 window;      // the clear area behind the introduction
    uniform vec4 plate;       // the part of the hero the letters cover
    uniform float ratio, type, press, touch, drift;
    out vec4 colour;

    const vec3 PALE = vec3(.886, .937, .910);
    const vec3 GREEN = vec3(.022, .186, .168);
    const vec3 PETROL = vec3(.020, .315, .335);
    const vec3 COBALT = vec3(.085, .215, .640);

    float away(vec2 p) { return textureLod(field, p / size, 0.).r; }
    float box(vec2 p) {
        vec2 q = abs(p - window.xy) - window.zw;
        return length(max(q, 0.)) + min(max(q.x, q.y), 0.);
    }
    // Pale part of a ruled line. "weight" is the share of the pitch it fills.
    float rule(float phase, float weight) {
        float f = abs(fract(phase) - .5) * 2.;
        float soft = clamp(fwidth(phase) * 1.5, .001, 1.);
        return (1. - smoothstep(weight - soft, weight + soft, f)) * smoothstep(0., .12, weight);
    }

    void main() {
        vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
        float unit = min(size.x, size.y);
        vec2 q = p / unit;

        // The press rolls from left to right once.
        float local = smoothstep(0., 1., (press * 1.4 - p.x / size.x) / .4);

        float d = away(p);
        float reach = type * .085;
        float relief = 1. - smoothstep(-.3 * reach, reach, d);
        float clear = box(p);
        float near = exp(-dot(p - pointer, p - pointer) / (unit * unit * .045)) * touch;

        float pitch = size.x < 760. ? 5.4 : 6.5;
        float swell = .055 * sin(q.x * 2.6 + .7) + .03 * sin(q.x * 5.1 - q.y * 3. + .4) + .02 * sin(q.y * 7. + q.x * 1.7);
        float height = relief * reach * .5 * local
            + (1. - smoothstep(-20., unit * .09, clear)) * unit * .022
            + near * unit * .05;
        float phase = (p.y * .9 + p.x * .2 + swell * unit + height + drift) / pitch;

        // Colour: green, moving to petrol, with cobalt where the sheet is lifted.
        vec3 ink = mix(GREEN, PETROL, smoothstep(.25, 1.1, p.x / size.x + .12 * sin(q.y * 3.)));
        ink = mix(ink, COBALT, near * .8);

        // Light the slope of the letters.
        vec2 e = vec2(2., 0);
        vec2 slope = vec2(away(p + e) - away(p - e), away(p + e.yx) - away(p - e.yx)) / 4.;
        vec2 lamp = normalize(vec2(-.6, -.8) + (pointer / size - .5) * touch * 1.6);
        float rim = (1. - smoothstep(0., reach * 1.15, d)) * step(0., d) * local;
        float lit = dot(slope, lamp) * rim;
        ink *= 1. - .62 * max(-lit, 0.);
        ink += vec3(.02, .10, .10) * max(lit, 0.);

        float weight = .25 - .17 * max(-lit, 0.) + .10 * max(lit, 0.) + .12 * near;
        weight *= smoothstep(4., 46., clear) * smoothstep(40., 130., p.y);
        vec3 ground = mix(ink, PALE, rule(phase, weight) * .92);

        // Letters are the same lines, pressed until they close up.
        vec3 face = mix(ink, PALE, rule(phase, mix(.25, 2.2, local)));
        float glyph = textureLod(letters, (p - plate.xy) / plate.zw, 0.).r;
        colour = vec4(mix(ground, face, glyph), 1);
    }`;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program));
        return;
    }
    gl.useProgram(program);
    const at = Object.fromEntries(["field", "letters", "size", "pointer", "window", "plate", "ratio", "type", "press", "touch", "drift"]
        .map(name => [name, gl.getUniformLocation(program, name)]));

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const unit of [0, 1]) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
        for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    }
    gl.uniform1i(at.field, 0);
    gl.uniform1i(at.letters, 1);

    // Exact distance transform (Felzenszwalb and Huttenlocher), one axis at a time.
    function spread(grid, w, h) {
        const n = Math.max(w, h);
        const row = new Float32Array(n), hull = new Int32Array(n), edge = new Float32Array(n + 1);
        function pass(start, step, count) {
            for (let i = 0; i < count; i++) row[i] = grid[start + i * step];
            hull[0] = 0; edge[0] = -1e9; edge[1] = 1e9;
            let k = 0;
            for (let i = 1; i < count; i++) {
                let cross;
                do {
                    const j = hull[k];
                    cross = (row[i] + i * i - row[j] - j * j) / (2 * (i - j));
                } while (cross <= edge[k] && --k > -1);
                hull[++k] = i; edge[k] = cross; edge[k + 1] = 1e9;
            }
            k = 0;
            for (let i = 0; i < count; i++) {
                while (edge[k + 1] < i) k++;
                const gap = i - hull[k];
                grid[start + i * step] = gap * gap + row[hull[k]];
            }
        }
        for (let x = 0; x < w; x++) pass(x, w, h);
        for (let y = 0; y < h; y++) pass(y * w, 1, w);
        return grid;
    }

    let width, height, ratio, quality = 1;

    // The heading's font, where each word's baseline starts, and the box its ink fills.
    function measure() {
        const style = getComputedStyle(words[0]);
        const origin = hero.getBoundingClientRect();
        // An empty inline block sits on the baseline.
        const probes = words.map(word => {
            const probe = document.createElement("i");
            probe.style.cssText = "display:inline-block";
            word.append(probe);
            return probe;
        });
        const marks = words.map((word, i) => ({
            text: word.textContent,
            x: word.getBoundingClientRect().left - origin.left,
            y: probes[i].getBoundingClientRect().bottom - origin.top
        }));
        for (const probe of probes) probe.remove();
        const heading = { marks, size: parseFloat(style.fontSize), font: `${style.fontSize} ${style.fontFamily}`, spacing: style.letterSpacing };
        const pen = document.createElement("canvas").getContext("2d");
        pen.font = heading.font;
        pen.letterSpacing = heading.spacing;
        const boxes = marks.map(({ text, x, y }) => {
            const box = pen.measureText(text);
            return [x - box.actualBoundingBoxLeft, y - box.actualBoundingBoxAscent, -x - box.actualBoundingBoxRight, -y - box.actualBoundingBoxDescent];
        });
        const [left, top, right, bottom] = [0, 1, 2, 3].map(side => Math.min(...boxes.map(box => box[side])));
        return Object.assign(heading, { left, top, right: -right, bottom: -bottom });
    }

    function typeset(heading, scale) {
        const sheet = document.createElement("canvas");
        sheet.width = Math.max(1, Math.round(width * scale));
        sheet.height = Math.max(1, Math.round(height * scale));
        const pen = sheet.getContext("2d");
        pen.scale(sheet.width / width, sheet.height / height);
        pen.fillStyle = "black";
        pen.fillRect(0, 0, width, height);
        pen.fillStyle = "white";
        pen.font = heading.font;
        pen.letterSpacing = heading.spacing;
        for (const { text, x, y } of heading.marks) pen.fillText(text, x, y);
        return sheet;
    }

    // The heading in white on black, cropped to its ink and a margin. The crop is the
    // left, top, width and height in page pixels.
    function print(heading, across, down, margin) {
        const sheet = document.createElement("canvas");
        const left = Math.floor((heading.left - margin) * across), top = Math.floor((heading.top - margin) * down);
        sheet.width = Math.ceil((heading.right + margin) * across) - left;
        sheet.height = Math.ceil((heading.bottom + margin) * down) - top;
        const pen = sheet.getContext("2d");
        pen.fillStyle = "black";
        pen.fillRect(0, 0, sheet.width, sheet.height);
        pen.setTransform(across, 0, 0, down, -left, -top);
        pen.fillStyle = "white";
        pen.font = heading.font;
        pen.letterSpacing = heading.spacing;
        for (const { text, x, y } of heading.marks) pen.fillText(text, x, y);
        return { sheet, crop: [left / across, top / down, sheet.width / across, sheet.height / down] };
    }

    function layout() {
        width = hero.clientWidth;
        height = hero.clientHeight;
        // Stay under about 2.6 million pixels, which older laptops can fill.
        ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (width * height)));

        const heading = measure();
        const low = typeset(heading, Math.min(1, 760 / width));
        const { width: w, height: h } = low;
        const pixels = low.getContext("2d").getImageData(0, 0, w, h).data;
        const outside = new Float32Array(w * h), inside = new Float32Array(w * h);
        for (let i = 0; i < outside.length; i++) {
            const a = pixels[i * 4] / 255;
            outside[i] = a === 1 ? 0 : a === 0 ? 1e9 : Math.max(0, .5 - a) ** 2;
            inside[i] = a === 0 ? 0 : a === 1 ? 1e9 : Math.max(0, a - .5) ** 2;
        }
        spread(outside, w, h);
        spread(inside, w, h);
        const toPage = width / w;
        const field = outside.map((value, i) => (Math.sqrt(value) - Math.sqrt(inside[i])) * toPage);
        gl.activeTexture(gl.TEXTURE0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, field);

        gl.activeTexture(gl.TEXTURE1);
        const { sheet, crop } = print(heading, Math.round(width * ratio) / width, Math.round(height * ratio) / height, 2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, sheet);
        gl.uniform4f(at.plate, ...crop);

        const frame = hero.getBoundingClientRect(), box = intro.getBoundingClientRect();
        gl.uniform2f(at.size, width, height);
        gl.uniform1f(at.type, heading.size);
        gl.uniform4f(at.window, box.left - frame.left + box.width / 2, box.top - frame.top + box.height / 2, box.width / 2, box.height / 2);
    }

    const state = { press: calm.matches ? 1 : 0, touch: 0, x: 0, y: 0, drift: 0 };
    const goal = { touch: 0, x: 0, y: 0, drift: 0 };
    let queued = 0, last = 0, slow = 0, visible = true;

    function draw(scale) {
        const w = Math.round(width * ratio * scale), h = Math.round(height * ratio * scale);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            gl.viewport(0, 0, w, h);
        }
        gl.uniform1f(at.ratio, w / width);
        gl.uniform1f(at.press, state.press);
        gl.uniform1f(at.touch, state.touch);
        gl.uniform1f(at.drift, state.drift);
        gl.uniform2f(at.pointer, state.x, state.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Frames are only drawn while something is moving.
    function tick(now) {
        queued = 0;
        const step = last ? Math.min(now - last, 50) : 16;
        // If frames run long, move at a lower resolution and settle sharp.
        if (last && now - last > 27 && ++slow > 6 && quality > .5) { quality -= .17; slow = 0; }
        last = now;
        state.press = Math.min(1, state.press + step / 1700);
        const ease = 1 - Math.exp(-step / 130);
        let moving = state.press < 1;
        for (const key of ["touch", "x", "y", "drift"]) {
            state[key] += (goal[key] - state[key]) * ease;
            if (Math.abs(goal[key] - state[key]) > (key === "touch" ? .004 : .3)) moving = true;
            else state[key] = goal[key];
        }
        draw(moving ? quality : 1);
        if (moving && visible) wake();
        else last = 0;
    }
    function wake() { queued ||= requestAnimationFrame(tick); }

    await document.fonts.load(`100px ${getComputedStyle(words[0]).fontFamily}`, "Zain Nawaz").catch(() => {});
    layout();
    draw(1);
    document.documentElement.classList.add("live");
    wake();

    let resizing;
    new ResizeObserver(() => {
        if (hero.clientWidth === width && hero.clientHeight === height) return;
        clearTimeout(resizing);
        resizing = setTimeout(() => { layout(); wake(); }, 120);
    }).observe(hero);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) wake();
    }).observe(hero);

    hero.addEventListener("pointermove", event => {
        if (calm.matches) return;
        const frame = hero.getBoundingClientRect();
        goal.x = event.clientX - frame.left;
        goal.y = event.clientY - frame.top;
        // Lift the sheet under the pointer, not from wherever it last was.
        if (state.touch < .02) { state.x = goal.x; state.y = goal.y; }
        goal.touch = 1;
        wake();
    });
    for (const name of ["pointerleave", "pointercancel"]) {
        hero.addEventListener(name, () => { goal.touch = 0; wake(); });
    }
    addEventListener("scroll", () => {
        if (calm.matches || !visible) return;
        goal.drift = scrollY * .22;
        wake();
    }, { passive: true });
    calm.addEventListener("change", () => {
        Object.assign(goal, { touch: 0, drift: 0 });
        state.press = 1;
        wake();
    });
    canvas.addEventListener("webglcontextlost", () => {
        document.documentElement.classList.remove("live");
        visible = false;
    });
})();
