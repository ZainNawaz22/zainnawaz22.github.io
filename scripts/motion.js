// One preference for both the WebGL piece and the rest of the page.
const motion = (() => {
    const system = matchMedia("(prefers-reduced-motion: reduce)");
    const button = document.querySelector("#motion");
    const root = document.documentElement;
    let paused = false;
    try { paused = localStorage.getItem("pause-motion") === "yes"; } catch {}

    function update() {
        root.toggleAttribute("data-still", system.matches || paused);
        button.hidden = system.matches;
        button.title = paused ? "Resume motion" : "Pause motion";
        button.setAttribute("aria-label", button.title);
        window.dispatchEvent(new Event("motionchange"));
    }
    button.addEventListener("click", () => {
        paused = !paused;
        try { localStorage.setItem("pause-motion", paused ? "yes" : "no"); } catch {}
        update();
    });
    system.addEventListener("change", update);
    update();
    return { get enabled() { return !root.hasAttribute("data-still"); } };
})();


(() => {
    // Remove entry classes after their first run. Changing the motion
    // preference later must never hide content that was already visible.
    function playOnce(element, className) {
        if (!motion.enabled) return;
        element.classList.add(className);
        const animations = element.getAnimations({ subtree: true })
            .filter(a => a.effect.getTiming().iterations !== Infinity);
        Promise.allSettled(animations.map(a => a.finished))
            .then(() => element.classList.remove(className));
    }

    playOnce(document.querySelector(".stage"), "entering");

    // Use the stationary hit areas for pointer math. Only the artwork inside
    // moves, so the animated surface can never slide out from under a click.
    function track(hitArea, target, update) {
        let frame = 0;
        function reset() {
            cancelAnimationFrame(frame);
            target.classList.remove("tracking");
            target.style.removeProperty("--x");
            target.style.removeProperty("--y");
            target.removeAttribute("data-frame");
        }
        hitArea.addEventListener("pointermove", event => {
            if (!motion.enabled || event.pointerType !== "mouse") return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const rect = target.getBoundingClientRect();
                const x = (event.clientX-rect.left) / rect.width;
                const y = (event.clientY-rect.top) / rect.height;
                if (x<0 || y<0 || x>1 || y>1 || !rect.width) return reset();
                target.classList.add("tracking");
                target.style.setProperty("--x",x*2-1);
                target.style.setProperty("--y",y*2-1);
                if (update) update(x);
            });
        });
        hitArea.addEventListener("pointerleave",reset);
        hitArea.addEventListener("pointercancel",reset);
        window.addEventListener("motionchange",reset);
    }
    for (const button of document.querySelectorAll(".actions a, .resume, .brand")) {
        track(button,button);
    }
    for (const art of document.querySelectorAll(".cover")) {
        track(art.closest(".project"), art, x => {
            if (art.classList.contains("sunset")) art.dataset.frame = Math.min(2, Math.floor(x*3));
        });
    }

    const reveals = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            playOnce(entry.target, "arrived");
            reveals.unobserve(entry.target);
        }
    }, { threshold:.08 });
    for (const el of document.querySelectorAll(".project, .roles article, .about img, .contact-line")) {
        reveals.observe(el);
    }
})();
