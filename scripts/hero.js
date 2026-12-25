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

    // Let the page start and paint before the hero does any work. Straight after a frame
    // its layout is done, so measuring it is free.
    const frame = () => new Promise(done => requestAnimationFrame(now => setTimeout(done, 0, now)));
    await frame();

    let width, height, ratio;
    function fit(scale) {
        const w = Math.round(width * ratio * scale), h = Math.round(height * ratio * scale);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
    }
    function resize() {
        width = hero.clientWidth;
        height = hero.clientHeight;
        // Stay under about 2.6 million pixels, which older laptops can fill.
        ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (width * height)));
        fit(1);
    }
    resize();
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "low-power" });
    if (!gl) return;

    // If the GPU goes away, show the plain heading again and stop for good.
    const lost = new AbortController(), { signal } = lost;
    canvas.addEventListener("webglcontextlost", () => {
        document.documentElement.classList.remove("live");
        lost.abort();
    });

    const REACH = .085;       // how far the letters press into the lines, as a share of their size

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
    uniform vec4 plate, bed;  // the parts of the hero that the letters and the field cover
    uniform float far, ratio, type, press, touch, drift;
    out vec4 colour;

    const vec3 PLAIN = vec3(.039, .220, .200);   // --green, which the hero shows before the press
    const vec3 PALE = vec3(.886, .937, .910);    // --pale, the heading's own colour
    const vec3 GREEN = vec3(.022, .186, .168);
    const vec3 PETROL = vec3(.020, .315, .335);
    const vec3 COBALT = vec3(.085, .215, .640);

    float away(vec2 p) {
        vec2 share = textureLod(field, (p - bed.xy) / bed.zw, 0.).rg;
        return (share.r - share.g) * far;
    }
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

        // The press rolls from left to right once. "local" is how far it has pressed here.
        float local = smoothstep(0., 1., (press * 1.4 - p.x / size.x) / .4);

        float d = away(p);
        float reach = type * ${REACH};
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
        ink = mix(PLAIN, mix(ink, COBALT, near * .8), local);

        // Light the slope of the letters. Elsewhere it would only be multiplied by zero.
        float lit = 0.;
        if (d >= 0. && d <= reach * 1.15) {
            vec2 e = vec2(2., 0);
            vec2 slope = vec2(away(p + e) - away(p - e), away(p + e.yx) - away(p - e.yx)) / 4.;
            vec2 lamp = normalize(vec2(-.6, -.8) + (pointer / size - .5) * touch * 1.6);
            lit = dot(slope, lamp) * (1. - smoothstep(0., reach * 1.15, d)) * local;
        }
        ink *= 1. - .62 * max(-lit, 0.);
        ink += vec3(.02, .10, .10) * max(lit, 0.);

        float weight = .25 - .17 * max(-lit, 0.) + .10 * max(lit, 0.) + .12 * near;
        weight *= smoothstep(4., 46., clear) * smoothstep(40., 130., p.y) * local;
        vec3 ground = mix(ink, PALE, rule(phase, weight) * .92);

        // The letters look like the plain heading from the first frame, so the name never
        // goes away. The press adds the lines around it.
        float glyph = textureLod(letters, (p - plate.xy) / plate.zw, 0.).r;
        colour = vec4(mix(ground, PALE, glyph), 1);
    }`;

    // The rest of the hero's setup runs here too, in three small passes. The heading is
    // drawn once, and "shrink" averages it down to the size each step needs.
    const shrink = `#version 300 es
    precision highp float;
    uniform sampler2D image;
    uniform vec4 map;         // where the first new pixel starts, and the old pixels in each
    out vec4 share;
    void main() {
        vec2 low = map.xy + floor(gl_FragCoord.xy) * map.zw, high = low + map.zw;
        ivec2 last = textureSize(image, 0) - 1;
        float sum = 0.;
        for (int y = int(floor(low.y)); float(y) < high.y; y++) for (int x = int(floor(low.x)); float(x) < high.x; x++) {
            vec2 part = min(high, vec2(x, y) + 1.) - max(low, vec2(x, y));
            sum += texelFetch(image, clamp(ivec2(x, y), ivec2(0), last), 0).r * part.x * part.y;
        }
        share = vec4(sum / (map.z * map.w));
    }`;
    // The distance field: the nearest ink up and down, then across. This is exact up to
    // "far". Red is the distance to the letters, green the distance to the gaps inside
    // and between them. A partly covered cell is up to half a cell away, so edges stay smooth.
    const down = `#version 300 es
    precision highp float;
    uniform sampler2D image;
    uniform float far;
    out uvec2 squares;
    void main() {
        ivec2 at = ivec2(gl_FragCoord);
        int last = textureSize(image, 0).y - 1;
        vec2 best = vec2(far * far);
        for (int y = max(at.y - int(far), 0); y <= min(at.y + int(far), last); y++) {
            float ink = texelFetch(image, ivec2(at.x, y), 0).r, gap = float(y - at.y);
            vec2 cover = vec2(ink, 1. - ink), edge = max(.5 - cover, 0.);
            best = min(best, gap * gap + edge * edge + step(cover, vec2(0)) * 1e9);
        }
        squares = floatBitsToUint(best);
    }`;
    const across = `#version 300 es
    precision highp float;
    uniform highp usampler2D image;
    uniform float far;
    out vec4 share;
    void main() {
        ivec2 at = ivec2(gl_FragCoord);
        int last = textureSize(image, 0).x - 1;
        vec2 best = vec2(far * far);
        for (int x = max(at.x - int(far), 0); x <= min(at.x + int(far), last); x++) {
            float gap = float(x - at.x);
            best = min(best, gap * gap + uintBitsToFloat(texelFetch(image, ivec2(x, at.y), 0).rg));
        }
        share = vec4(sqrt(best) / far, 0, 1);
    }`;

    function link(source) {
        const program = gl.createProgram();
        for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, text);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        return program;
    }
    const programs = [fragment, shrink, down, across].map(link);

    // The browser compiles these off the main thread, as long as nothing asks how it went
    // before it is done.
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const compiled = () => !parallel || programs.every(program => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
    // Only the first family: a fallback this device lacks would end the wait early.
    await document.fonts.load(`100px ${getComputedStyle(words[0]).fontFamily.split(",")[0]}`, "Zain Nawaz").catch(() => {});
    // The frames spent waiting also show how often this display draws. A power saver may
    // hold it to 30 a second, and drawing less would not make that any faster.
    const gaps = [];
    let before = await frame();
    do {
        const now = await frame();
        gaps.push(now - before);
        before = now;
    } while (gaps.length < 5 || !compiled());
    let beat = Math.min(34, gaps.sort((a, b) => a - b)[gaps.length >> 1]);

    if (signal.aborted) return;
    for (const program of programs) {
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue;
        console.error(gl.getProgramInfoLog(program));
        return;
    }
    // Where each program keeps its uniforms.
    const [at, ...steps] = programs.map((program, i) => Object.fromEntries(
        (i ? ["image", "map", "far"] : ["field", "letters", "size", "pointer", "window", "plate", "bed", "far", "ratio", "type", "press", "touch", "drift"])
            .map(name => [name, gl.getUniformLocation(program, name)])));

    // One texture unit each. The last three only hold steps on the way to the first two.
    const FIELD = 0, LETTERS = 1, SHEET = 2, INK = 3, SQUARES = 4;
    const textures = [gl.LINEAR, gl.LINEAR, gl.NEAREST, gl.NEAREST, gl.NEAREST].map((filter, unit) => {
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, filter);
        for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
        return texture;
    });
    const target = gl.createFramebuffer();
    gl.useProgram(programs[0]);
    gl.uniform1i(at.field, FIELD);
    gl.uniform1i(at.letters, LETTERS);

    // Runs one step from a texture into another of the given size.
    function run(step, from, to, { w, h }, format, far, map = [0, 0, 1, 1]) {
        gl.activeTexture(gl.TEXTURE0 + to);
        gl.texImage2D(gl.TEXTURE_2D, 0, format[0], w, h, 0, format[1], format[2], null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[to], 0);
        gl.viewport(0, 0, w, h);
        gl.useProgram(programs[step]);
        const { image, ...rest } = steps[step - 1];
        gl.uniform1i(image, from);
        gl.uniform1f(rest.far, far);
        gl.uniform4f(rest.map, ...map);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    let engraved, clearing, quality = 1;

    // The middle and half the size of an element, from the hero's corner.
    function around(element) {
        const frame = hero.getBoundingClientRect(), box = element.getBoundingClientRect();
        return [box.left - frame.left + box.width / 2, box.top - frame.top + box.height / 2, box.width / 2, box.height / 2];
    }

    // The heading's font, where each piece of text starts, and the box its ink fills.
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
        // Safari before 18.4 can't space letters on a canvas, so there each one is placed
        // where the page has it.
        const spaced = "letterSpacing" in CanvasRenderingContext2D.prototype, range = new Range();
        const marks = words.flatMap((word, i) => {
            const y = probes[i].getBoundingClientRect().bottom - origin.top;
            let end = 0;
            return (spaced ? [word.textContent] : [...word.textContent]).map(text => {
                range.setStart(word.firstChild, end);
                range.setEnd(word.firstChild, end += text.length);
                return { text, x: range.getBoundingClientRect().left - origin.left, y };
            });
        });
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

    // The whole pixels that cover the heading and a margin, at the given scale.
    function crop(heading, across, down, margin) {
        const left = Math.floor((heading.left - margin) * across), top = Math.floor((heading.top - margin) * down);
        return {
            left, top, across, down,
            w: Math.ceil((heading.right + margin) * across) - left,
            h: Math.ceil((heading.bottom + margin) * down) - top
        };
    }
    const place = ({ left, top, w, h, across, down }) => [left / across, top / down, w / across, h / down];

    // The heading in white on black.
    function print(heading, { left, top, w, h, across, down }) {
        const sheet = document.createElement("canvas");
        sheet.width = w;
        sheet.height = h;
        const pen = sheet.getContext("2d");
        pen.fillStyle = "black";
        pen.fillRect(0, 0, w, h);
        pen.setTransform(across, 0, 0, down, -left, -top);
        pen.fillStyle = "white";
        pen.font = heading.font;
        pen.letterSpacing = heading.spacing;
        for (const { text, x, y } of heading.marks) pen.fillText(text, x, y);
        return sheet;
    }

    // Prints the heading and turns it into the letters and the field.
    function engrave(heading) {
        const sharp = crop(heading, Math.round(width * ratio) / width, Math.round(height * ratio) / height, 2);
        // Chrome draws type above 324 pixels from its outlines. Below that it first makes
        // a mask of each letter, which takes several times longer.
        const scale = 340 / heading.size;
        const sheet = scale > ratio ? crop(heading, scale, scale, 2) : sharp;
        gl.activeTexture(gl.TEXTURE0 + SHEET);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, print(heading, sheet));

        // The lines bend up to 1.15 of a reach from the letters, and the slope looks two
        // pixels further. Past that, every distance is only "far", so the field ends there.
        const cell = Math.max(1, width / 760), far = (heading.size * REACH * 1.15 + 2) / cell + 2;
        const grid = crop(heading, Math.round(width / cell) / width, Math.round(height / cell) / height, far * cell);
        const ONE = [gl.R8, gl.RED, gl.UNSIGNED_BYTE];
        const onto = ({ left, top, across, down }) => {
            const x = sheet.across / across, y = sheet.down / down;
            return [left * x - sheet.left, top * y - sheet.top, x, y];
        };
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        run(1, SHEET, LETTERS, sharp, ONE, 0, onto(sharp));
        run(1, SHEET, INK, grid, ONE, 0, onto(grid));
        run(2, INK, SQUARES, grid, [gl.RG32UI, gl.RG_INTEGER, gl.UNSIGNED_INT], far);
        run(3, SQUARES, FIELD, grid, [gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV], far);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        gl.useProgram(programs[0]);
        gl.uniform4f(at.plate, ...place(sharp));
        gl.uniform4f(at.bed, ...place(grid));
        gl.uniform1f(at.far, far * cell);
        gl.uniform1f(at.type, heading.size);
    }

    function layout() {
        resize();
        // Many changes of height leave the heading as it was.
        const heading = measure(), key = JSON.stringify([heading, width, ratio]);
        if (key !== engraved) engrave(heading);
        engraved = key;
        clearing = around(intro);
        gl.uniform2f(at.size, width, height);
        gl.uniform4f(at.window, ...clearing);
    }

    const state = { press: calm.matches ? 1 : 0, touch: 0, x: 0, y: 0, drift: 0 };
    const goal = { touch: 0, x: 0, y: 0, drift: 0 };
    let queued = 0, settling = 0, last = 0, visible = true;
    let ran = 0, slow = 0, steady = 0, patience = 60;

    function draw(scale) {
        fit(scale);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform1f(at.ratio, canvas.width / width);
        gl.uniform1f(at.press, state.press);
        gl.uniform1f(at.touch, state.touch);
        gl.uniform1f(at.drift, state.drift);
        gl.uniform2f(at.pointer, state.x, state.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // If frames run long, move at a lower resolution. Once they are steady again, raise it,
    // but wait longer each time that turns out to be too much.
    function pace(gap) {
        // The first few frames after a rest are late for reasons of their own.
        ran = gap ? ran + 1 : 0;
        if (ran < 4) return;
        if (gap < beat) beat += (gap - beat) * .1;
        const long = gap > Math.max(27, beat * 1.6);
        slow = long ? slow + 1 : Math.max(0, slow - .25);
        steady = long ? 0 : steady + 1;
        if (slow > 6 && quality > .5) {
            quality -= .17;
            slow = 0;
            patience *= 2;
        } else if (steady > patience && quality < 1) {
            quality = Math.min(1, quality + .17);
            steady = 0;
        }
    }

    // Frames are only drawn while something is moving.
    function tick(now) {
        queued = 0;
        const gap = last && now - last, step = gap ? Math.min(gap, 50) : 16;
        pace(gap);
        last = now;
        state.press = Math.min(1, state.press + step / 1700);
        const ease = 1 - Math.exp(-step / 130);
        let moving = state.press < 1;
        for (const key of ["touch", "x", "y", "drift"]) {
            state[key] += (goal[key] - state[key]) * ease;
            if (Math.abs(goal[key] - state[key]) > (key === "touch" ? .004 : .3)) moving = true;
            else state[key] = goal[key];
        }
        draw(quality);
        if (moving && visible) return wake();
        last = 0;
        // Settle sharp, but not between two moves of the pointer: each change of
        // resolution makes the browser allocate the canvas again.
        if (quality < 1) settling = setTimeout(draw, 400, 1);
    }
    function wake() {
        clearTimeout(settling);
        queued ||= requestAnimationFrame(tick);
    }

    layout();
    draw(1);
    document.documentElement.classList.add("live");
    wake();

    let resizing;
    const sizes = new ResizeObserver(() => {
        if (hero.clientWidth === width && hero.clientHeight === height && `${around(intro)}` === `${clearing}`) return;
        clearTimeout(resizing);
        resizing = setTimeout(() => { layout(); wake(); }, 120);
    });
    // The introduction also changes on its own, when its font arrives.
    for (const element of [hero, intro]) sizes.observe(element);
    const sight = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) wake();
    });
    sight.observe(hero);

    hero.addEventListener("pointermove", event => {
        if (calm.matches) return;
        const frame = hero.getBoundingClientRect();
        goal.x = event.clientX - frame.left;
        goal.y = event.clientY - frame.top;
        // Lift the sheet under the pointer, not from wherever it last was.
        if (state.touch < .02) { state.x = goal.x; state.y = goal.y; }
        goal.touch = 1;
        wake();
    }, { signal });
    for (const name of ["pointerleave", "pointercancel"]) {
        hero.addEventListener(name, () => { goal.touch = 0; wake(); }, { signal });
    }
    addEventListener("scroll", () => {
        if (calm.matches || !visible) return;
        goal.drift = scrollY * .22;
        wake();
    }, { passive: true, signal });
    calm.addEventListener("change", () => {
        Object.assign(goal, { touch: 0, drift: 0 });
        state.press = 1;
        wake();
    }, { signal });
    signal.addEventListener("abort", () => {
        cancelAnimationFrame(queued);
        clearTimeout(settling);
        clearTimeout(resizing);
        sizes.disconnect();
        sight.disconnect();
    });
})();
