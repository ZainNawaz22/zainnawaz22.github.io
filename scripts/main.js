const views = document.querySelector(".views");
const featured = document.querySelector(".featured");
views.hidden = false;
for (const button of views.querySelectorAll("button")) {
    button.addEventListener("click", () => {
        if (button.getAttribute("aria-pressed") === "true") return;
        const change = () => {
            featured.classList.toggle("list", button.dataset.view === "list");
            for (const option of views.querySelectorAll("button")) {
                option.setAttribute("aria-pressed", String(option === button));
            }
        };
        if (document.startViewTransition && motion.enabled) document.startViewTransition(change);
        else change();
    });
}

// Keep native disclosures as a fallback. Move the original study into the
// modal so that its screenshots, IDs and interactive state only exist once.
const dialog = document.querySelector("dialog.sheet");
if (dialog.showModal) {
    let restoreStudy;
    // The native close event is queued. A second project can open before
    // it runs, so restore the previous study before reusing this dialog.
    function restore() {
        restoreStudy?.();
        restoreStudy = null;
    }
    for (const summary of document.querySelectorAll("summary")) {
        const title = summary.closest(".project").querySelector("h3").textContent;
        summary.setAttribute("aria-label", summary.textContent.trim() + " for " + title);
        summary.setAttribute("aria-haspopup", "dialog");
        summary.addEventListener("click", event => {
            event.preventDefault();
            if (dialog.open) return;
            restore();
            const source = summary.parentElement;
            const project = source.closest(".project");
            const study = source.querySelector(".study");
            const card = project.getBoundingClientRect();
            const direct = project.querySelector(".direct");
            const meta = dialog.querySelector(".sheet-meta");
            // The head borrows the card's cover colour, stack and link.
            const cover = project.querySelector(".cover");
            const tone = cover && ["sunset", "sky", "sage", "lilac"].find(name => cover.classList.contains(name));
            if (tone) dialog.dataset.tone = tone;
            else delete dialog.dataset.tone;
            meta.querySelector(".stack").textContent = project.querySelector(".stack").textContent;
            if (direct) meta.append(direct);
            restoreStudy = () => {
                if (direct) source.after(direct);
                source.append(study);
            };
            dialog.querySelector("#detail-title").textContent = title;
            dialog.append(study);
            dialog.style.setProperty("--origin", (card.left + card.width/2 < innerWidth/2 ? "24%" : "76%") +
                (card.top + card.height/2 < innerHeight/2 ? " 10%" : " 90%"));
            dialog.showModal();
            dialog.scrollTop = 0;
        });
    }

    dialog.addEventListener("close", () => {
        if (!dialog.open) restore();
    });
    for (const modal of document.querySelectorAll("dialog")) {
        modal.addEventListener("click", event => {
            if (event.target !== modal) return;
            const box = modal.getBoundingClientRect();
            if (event.clientX < box.left || event.clientX > box.right ||
                event.clientY < box.top || event.clientY > box.bottom) modal.close();
        });
    }

    // A second native dialog preserves scroll and keyboard focus in the case study.
    const viewer = document.querySelector("#image-viewer");
    const frame = viewer.querySelector(".image-frame");
    const zoom = viewer.querySelector("[aria-pressed]");
    function setZoom(expanded) {
        zoom.setAttribute("aria-pressed", String(expanded));
        frame.classList.toggle("zoomed", expanded);
        frame.scrollTo(0, 0);
    }
    zoom.addEventListener("click", () => setZoom(!frame.classList.contains("zoomed")));
    frame.addEventListener("click", () => zoom.click());
    for (const link of document.querySelectorAll(".screenshot")) {
        link.setAttribute("aria-haspopup", "dialog");
        link.insertAdjacentHTML("beforeend", '<span class="zoom" aria-hidden="true"><svg class="icon"><use href="#expand"/></svg></span>');
        link.addEventListener("click", event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const image = link.querySelector("img").cloneNode();
            image.loading = "eager";
            frame.replaceChildren(image);
            setZoom(false);
            viewer.showModal();
        });
    }
}

const roleSwitch = document.querySelector(".roles-switch");
const roleButtons = [...roleSwitch.querySelectorAll("button")];
const actions = document.querySelector(".booking-actions").children;
function selectRole(index) {
    roleButtons.forEach((button, i) => {
        button.setAttribute("aria-pressed", String(i === index));
        actions[i].hidden = i !== index;
    });
}
roleButtons.forEach((button, i) => button.addEventListener("click", () => selectRole(i)));
selectRole(0);
roleSwitch.hidden = false;

// In this 5-bit example, node IDs are evenly spaced. Each finger points
// to a successor 4, 8 or 16 positions ahead, wrapping at the end of the ring.
const slider = document.querySelector("#key");
const route = document.querySelector("#route");
const position = document.querySelector("#position");
const hops = document.querySelector("#hops");

function drawLookup() {
    const key = slider.valueAsNumber;
    const path = [0];
    let current = 0;
    while (current < key) {
        current += [16, 8, 4].find(step => current + step < key) || 4;
        path.push(current % 32);
    }
    function point(id, radius = 105) {
        const angle = id * Math.PI / 16;
        return [160 + radius * Math.sin(angle), 145 - radius * Math.cos(angle)];
    }
    function shape(tag, attrs, label) {
        const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
        if (label !== undefined) item.textContent = label;
        route.append(item);
    }

    position.value = key;
    route.replaceChildren();
    shape("circle", { cx: 160, cy: 145, r: 105, fill: "none", stroke: "#bdbab2" });
    shape("polyline", { pathLength: 1, points: path.map(id => point(id).join(",")).join(" "),
        fill: "none", stroke: "var(--accent)", "stroke-width": 3 });
    const [x, y] = point(key, 133);
    shape("circle", { cx: x, cy: y, r: 5, fill: "var(--accent)" });
    for (let id = 0; id < 32; id += 4) {
        const [cx, cy] = point(id);
        shape("circle", { cx, cy, r: 19, fill: id === path.at(-1) ? "var(--rust)" :
            path.includes(id) ? "var(--ink)" : "#eae8e1" });
        shape("text", { x: cx, y: cy + 5, "text-anchor": "middle",
            fill: path.includes(id) ? "white" : "var(--ink)" }, id);
    }
    hops.textContent = path.join(" → ") + ". Stored at node " + path.at(-1) + ".";
}

slider.addEventListener("input", drawLookup);
document.querySelector(".ring").hidden = false;
drawLookup();


const copyEmail = document.querySelector("#copy-email");
if (navigator.clipboard?.writeText) {
    copyEmail.hidden = false;
    const status = copyEmail.querySelector('[role="status"]');
    const link = document.querySelector(".email");
    let clearMessage;
    copyEmail.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(link.textContent.trim());
            copyEmail.classList.add("copied");
            status.textContent = "Copied";
        } catch {
            const range = document.createRange();
            range.selectNodeContents(link.firstChild);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            status.textContent = "Select Copy";
        }
        clearTimeout(clearMessage);
        clearMessage = setTimeout(() => {
            status.textContent = "";
            copyEmail.classList.remove("copied");
        }, 1900);
    });
}
