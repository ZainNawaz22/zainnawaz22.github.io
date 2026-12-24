const find = selector => document.querySelector(selector);

function verdict(node, word, reason, result = "") {
    node.dataset.result = result;
    const strong = document.createElement("strong");
    strong.textContent = word;
    node.replaceChildren(strong, " ", Object.assign(document.createElement("span"), { textContent: reason }));
}

// TradeMind: the same rules as the real checker. Every number must be on the
// fact sheet, the stored decision must appear in capitals, and numbers in words,
// other decisions, banned phrases and long text are refused. It never reads what
// the words around a number say, which is what the two known limits show.
let rules;
const review = text => (rules ||= checkerRules())(text);
function checkerRules() {
    const LIMIT = 900, DATE = "2026-09-23", DECISION = "BUY", OTHERS = ["HOLD", "AVOID"];
    const BANNED = ["guarantee", "will rise", "will fall", "will beat", "will outperform", "target", "you should", "risk-free", "$"];
    const NUMBER = /-?\p{Nd}+(?:,\p{Nd}{3})*(?:\.\p{Nd}+)?%?/gu;
    // "one", "first", "second" and "third" are allowed: a faithful summary needs them.
    const TENS = "twen|thir|for|fif|six|seven|eigh|nine", TEENS = "thir|four|fif|six|seven|eigh|nine";
    const WORDS = whole(`zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:${TEENS})teen|(?:${TENS})ty`
        + `|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|(?:${TEENS})teenth|(?:${TENS})tieth|(?:hundred|thousand)th`
        + "|tens|dozens?|(?:hundred|thousand|million|billion)s?|half|halves|halved|quarters?|twice"
        + "|(?:double|triple|treble|quadruple)d?|percent|per\\s+cent|[a-z]*fold", "giu");

    function whole(pattern, flags) {
        return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`, flags);
    }
    // A minus sign counts before a digit. An en dash does too, unless it joins a range.
    function numbers(text) {
        return text.replace(/−(?=\d)|(?<!\d)–(?=\d)/g, "-").replaceAll(DATE, " ").match(NUMBER) || [];
    }
    const size = token => Number(token.normalize("NFKC").replace(/[,%]/g, ""));

    // The fact sheet is the table on the page, so the two cannot disagree. The
    // size of a fall is allowed too: "fell 0.86%" is a faithful way to write −0.86%.
    const facts = [...document.querySelectorAll("#facts tr:not(:first-child)")].flatMap(row => numbers(row.textContent));
    const percents = facts.filter(fact => fact.endsWith("%")).map(size).flatMap(value => value < 0 ? [value, -value] : [value]);
    const plain = facts.filter(fact => !fact.endsWith("%")).map(size);

    function supported(token) {
        const places = token.replace("%", "").split(".")[1]?.length || 0;
        return (token.endsWith("%") ? percents : plain).some(value =>
            places ? Number(value.toFixed(Math.min(places, 100))) === size(token) : Number.isInteger(value) && value === size(token));
    }

    // Returns every problem found. An empty list means the text passes.
    return text => {
        const body = text.trim(), lower = body.toLowerCase(), length = [...body].length, problems = [];
        if (!body) problems.push("The summary is empty.");
        if (length > LIMIT) problems.push(`It has ${length} characters. The limit is ${LIMIT}.`);
        for (const token of numbers(body)) {
            if (!supported(token)) problems.push(`${token} isn’t on the fact sheet.`);
        }
        for (const [word] of body.matchAll(WORDS)) problems.push(`“${word}” is written in words.`);
        if (!whole(DECISION, "u").test(body)) problems.push(`The decision, ${DECISION}, is missing in capitals.`);
        for (const other of OTHERS) {
            const title = other[0] + other.slice(1).toLowerCase();
            if (whole(`(?:${other}|${title})[Ss]?`, "u").test(body)) problems.push(`${other} isn’t the stored decision.`);
        }
        for (const phrase of BANNED) if (lower.includes(phrase)) problems.push(`“${phrase}” is banned.`);
        return [...new Set(problems)];
    };
}

{
    const STORED = 0.86;
    const checker = find("#checker"), evidence = find("#evidence");
    const amount = find("#amount"), word = find("#word"), claim = checker.querySelector(".claim");
    const result = checker.querySelector(".verdict"), reset = checker.querySelector(".reset");
    const plate = evidence.querySelector(".plate");
    amount.disabled = word.disabled = false;

    // Zoom the report to the marked value, without showing past its edges.
    function look(view) {
        if (view) evidence.dataset.view = view;
        const mark = plate.querySelector(`.${evidence.dataset.view}`);
        if (!mark) return void (plate.style.transform = "");
        const scale = 1.8;
        const place = (start, size, frame, whole) =>
            Math.round(Math.min(0, Math.max(frame - whole * scale, frame / 2 - (start + size / 2) * scale)));
        const x = place(mark.offsetLeft, mark.offsetWidth, evidence.clientWidth, plate.offsetWidth);
        const y = place(mark.offsetTop, mark.offsetHeight, evidence.clientHeight, plate.offsetHeight);
        plate.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }
    new ResizeObserver(() => look()).observe(evidence);
    reset.hidden = false;
    let caught = false;

    function check() {
        const typed = amount.value.trim().replace(",", ".");
        const value = typed === "" ? NaN : Number(typed);
        const swapped = word.textContent === "above";
        const sentence = [...claim.childNodes].map(node => node.contains(amount) ? `${typed}%` : node.textContent).join("");
        // The sentence with its own number is known to pass, so loading the page builds no rules.
        const wrong = value !== STORED && review(sentence).length > 0;
        amount.parentElement.classList.toggle("flagged", wrong && !Number.isNaN(value));
        word.setAttribute("aria-label", swapped ? "above, swap for below" : "below, swap for above");
        reset.toggleAttribute("data-idle", value === STORED && !swapped);
        if (Number.isNaN(value)) {
            verdict(result, "Waiting", "Type a percentage.");
            look("all");
        } else if (wrong) {
            caught = true;
            verdict(result, "Caught", `The report says ${STORED}%.`, "flag");
            look("number");
        } else if (swapped) {
            verdict(result, "Missed", "It checks the numbers, not the words around them.", "miss");
            look("average");
        } else if (value !== STORED) {
            verdict(result, "Passed", `${STORED} rounds to ${typed}.`);
            look("number");
        } else {
            // The only instruction: what to try next.
            verdict(result, "Passed", caught ? "Now swap “below”." : "Now change the number.");
            look("all");
        }
    }
    amount.addEventListener("input", check);
    word.addEventListener("click", () => {
        // One mistake at a time: a wrong number would hide what the swap shows.
        amount.value = STORED;
        word.textContent = word.textContent === "below" ? "above" : "below";
        check();
    });
    reset.addEventListener("click", () => {
        amount.value = STORED;
        word.textContent = "below";
        check();
        amount.focus();
    });
    check();
}

// Write your own: the same rules on free text, with the two mistakes they let through.
{
    const TEXTS = {
        faithful: "On 2026-09-23, Brindlewood Software closed at 392.60, down 0.86% and below its 50-day average. It passes 20 of 30 rule-based checks and is rated BUY, with a demo score of 0.73.",
    };
    TEXTS.direction = TEXTS.faithful.replace("below", "above");
    TEXTS.roles = TEXTS.faithful.replace("20 of 30", "30 of 20");
    // The checker cannot see these. The page can, because it knows the sample.
    const LIMITS = [
        [/(?<!not )\babove (?:its|the) (?:50-day )?average/i, "The price is below the average. The checker doesn’t read direction."],
        [/\b(?:rose|rising|gained|up)(?: by)? 0\.(?:86|9)%/i, "The price fell. The checker doesn’t read direction."],
        [/\b30 (?:out )?of (?:the )?20\b/i, "It’s 20 of 30. Both numbers are on the sheet, so the swap gets through."],
    ];
    const SHOWN = 8;
    const panel = find("#own"), text = find("#summary"), list = panel.querySelector(".problems");
    const result = panel.querySelector(".verdict");
    let timer, last;
    panel.hidden = false;

    function check() {
        clearTimeout(timer);
        if (text.value === last) return;
        last = text.value;
        const problems = review(last), limit = LIMITS.find(([pattern]) => pattern.test(last));
        const items = problems.slice(0, SHOWN);
        if (problems.length > SHOWN) items.push(`And ${problems.length - SHOWN} more.`);
        list.replaceChildren(...items.map(item => Object.assign(document.createElement("li"), { textContent: item })));
        if (problems.length) verdict(result, "Caught", problems.length === 1 ? "1 problem." : `${problems.length} problems.`, "flag");
        else if (limit) verdict(result, "Missed", limit[1], "miss");
        else verdict(result, "Passed", "The numbers and the decision match the sheet.");
    }
    // Wait for a pause, so a screen reader hears one result and not one per key.
    text.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(check, 500); });
    for (const button of panel.querySelectorAll("[data-text]")) {
        button.addEventListener("click", () => { text.value = TEXTS[button.dataset.text]; check(); });
    }
    text.value = TEXTS.faithful;
    panel.addEventListener("toggle", check);
}

// Umrah ERP: one request ID records one payment, however often it is sent. The
// same ID with the same amount returns that payment, and with another amount is refused.
{
    const ROWS = 4, AMOUNT = 450;
    const panel = find("#payments"), log = find("#log"), result = panel.querySelector(".verdict");
    const counts = { sent: 0, recorded: 0 }, paid = new Map();
    let opening = true;
    panel.hidden = false;

    const latest = () => [...paid.keys()].at(-1);
    const fresh = () => `sample-${String(paid.size + 1).padStart(4, "0")}`;

    function count(name) {
        const node = find(`#${name}`);
        node.textContent = ++counts[name];
        if (opening) return;
        node.closest("dl").dataset.digits = Math.min(3, String(counts.sent).length);
        node.classList.remove("bump");
        void node.offsetWidth;
        node.classList.add("bump");
    }
    function send(id, amount) {
        const outcome = !paid.has(id) ? "Recorded" : paid.get(id) === amount ? "Already paid" : "Conflict";
        count("sent");
        if (outcome === "Recorded") {
            paid.set(id, amount);
            count("recorded");
        }
        const row = document.createElement("tr");
        row.append(...[id, amount, outcome].map(text => Object.assign(document.createElement("td"), { textContent: text })));
        log.prepend(row);
        while (log.rows.length > ROWS) log.lastChild.remove();
        return outcome;
    }
    find("#pay").addEventListener("click", () => verdict(result, send(latest(), AMOUNT), "Same request ID."));
    find("#pay-other").addEventListener("click", () => verdict(result, send(latest(), 520), `That ID already paid ${AMOUNT}.`, "flag"));
    find("#pay-new").addEventListener("click", () => verdict(result, send(fresh(), AMOUNT), "New request ID."));
    find("#pay-pair").addEventListener("click", () => {
        const id = fresh();
        send(id, AMOUNT);
        send(id, AMOUNT);
        verdict(result, "Recorded", "Two requests with one ID made one payment.");
    });
    // Start with one payment and its retry.
    send(fresh(), AMOUNT);
    verdict(result, send(latest(), AMOUNT), "Same request ID.");
    opening = false;
}

// CV Tailor: which named skills are on resume.pdf. Boxes are page-one positions
// in PDF points from the top left (left, top, right, bottom). An empty list means
// the skill is only under Technical Skills on page two. Update these with the PDF.
{
    // How a job post may write the name: "any" ignores case, "exact" does not, and
    // "list" is for names that are also words or letters, so it needs a list around it.
    const word = (name, any) => ({ any, exact: `${name}|${name.toUpperCase()}`, loose: name.toLowerCase() });
    const RESUME = {
        Python: [[[258, 127, 287, 136], [195, 182, 225, 191], [525, 390, 554, 399], [318, 495, 350, 504], [465, 619, 497, 628]]],
        SQL: [[[234, 127, 252, 136], [527, 312, 546, 321]]],
        pandas: [[[294, 127, 322, 136]]],
        PySpark: [[[328, 127, 362, 136], [446, 312, 480, 321]]],
        Spark: [[[501, 312, 524, 321]], word("Spark", "apache spark")],
        "Spark SQL": [[[501, 312, 546, 321]]],
        Excel: [[[371, 127, 393, 136]], { any: "(?:ms|microsoft) excel", exact: "Excel(?!\\s+(?:at|in an?)\\b)|EXCEL", loose: "excel" }],
        "Power BI": [[[417, 127, 454, 136], [309, 360, 347, 369]], { any: "power\\s?bi" }],
        Databricks: [[[231, 312, 275, 321], [251, 323, 295, 332]]],
        TypeScript: [[[240, 138, 284, 147], [69, 401, 114, 410], [433, 495, 481, 504], [440, 516, 485, 525], [371, 619, 419, 628], [47, 744, 95, 753]]],
        "C++": [[[246, 182, 267, 191], [137, 401, 158, 410]]],
        React: [[[211, 138, 234, 147], [75, 171, 98, 180], [401, 495, 426, 504], [399, 516, 422, 525]], word("React", "react[. ]?js")],
        "Next.js": [[[177, 138, 205, 147], [426, 619, 458, 628], [511, 640, 540, 649]], { any: "next[. ]?js" }],
        FastAPI: [[[290, 138, 324, 147], [36, 171, 70, 180], [357, 495, 395, 504], [360, 516, 393, 525], [504, 619, 542, 628], [69, 651, 102, 660], [368, 675, 401, 684]]],
        "TanStack Query": [[[61, 160, 126, 169], [257, 630, 329, 639], [219, 710, 285, 719]], { any: "(?:tanstack|react) query" }],
        PWA: [[[252, 160, 274, 169], [352, 662, 374, 671]], { any: "pwas?|progressive web apps?" }],
        SQLAlchemy: [[[107, 630, 165, 639]]],
        Alembic: [[[316, 651, 349, 660]]],
        PostgreSQL: [[[329, 138, 377, 147], [488, 495, 542, 504], [491, 516, 539, 525], [47, 630, 100, 639], [108, 651, 156, 660]], { any: "postgres(?:ql)?" }],
        "Model Context Protocol": [[[432, 138, 529, 147], [536, 138, 557, 147], [545, 149, 566, 158], [292, 619, 317, 628], [172, 630, 196, 639], [183, 675, 280, 684], [287, 675, 308, 684], [446, 721, 468, 730]], { any: "model context protocol", exact: "MCP" }],
        "OAuth 2.1": [[[87, 149, 130, 158], [203, 630, 250, 639], [426, 675, 468, 684]], { any: "oauth(?:\\s?2(?:\\.\\d)?)?" }],
        RBAC: [[[485, 149, 512, 158], [477, 651, 504, 660], [207, 721, 233, 730]], { any: "rbac|role-based access control" }],
        Clerk: [[[197, 506, 221, 515], [293, 607, 315, 616]], { any: "clerk(?:\\.js| auth(?:entication)?)" }],
        "REST APIs": [[[203, 390, 251, 399]], { any: "rest(?:ful)?\\s+(?:apis?|services?)|restful", exact: "REST" }],
        LLM: [[[174, 171, 194, 180], [159, 585, 179, 594], [146, 607, 166, 616]], { any: "llms?|large language models?" }],
        PyTorch: [[[47, 506, 85, 515]]],
        LightGBM: [[[91, 506, 139, 515], [222, 538, 265, 547]]],
        FinBERT: [[[146, 506, 190, 515], [374, 538, 413, 547]]],
        LSTM: [[[485, 527, 511, 536]], { any: "lstms?" }],
        "Tree-sitter": [[[102, 744, 148, 753]]],
        Qdrant: [[[155, 744, 187, 753]]],
        "Google Gemini": [[[194, 744, 261, 753]], { any: "(?:google )?gemini" }],
        OpenRouter: [[[268, 744, 321, 753]]],
        Cytoscape: [[[328, 744, 373, 753]], { any: "cytoscape(?:\\.js)?" }],
        Docker: [[[228, 506, 259, 515]]],
        "CI/CD": [[[379, 607, 408, 616]], { any: "ci\\s?/\\s?cd" }],
        Pytest: [[[437, 607, 462, 616]]],
        Vitest: [[[523, 607, 548, 616], [380, 744, 407, 753]]],
        "VS Code": [[[555, 171, 567, 180], [36, 182, 57, 191], [439, 733, 480, 742]], { any: "vs\\s?code|visual studio code" }],
        JavaScript: [[], { any: "java\\s?script", exact: "JS" }],
        HTML: [[]], CSS: [[]], Kotlin: [[]], "C#": [[]], LangChain: [[]], Pygame: [[]], SFML: [[]], Redis: [[]], SQLite: [[]],
        Firebase: [[]], Git: [[]], GitHub: [[]], "GitHub Actions": [[]], Nginx: [[]], MLflow: [[]], DVC: [[]], "Android Studio": [[]],
        "Assembly 8086": [[], { any: "assembly 8086|(?:8086|x86) assembly|assembly language" }],
        "Tailwind CSS": [[], { any: "tailwind(?: css)?" }],
        Vite: [[], word("Vite")],
        PyQt: [[], { any: "pyqt" }],
        Flutter: [[], word("Flutter")],
        "Node.js": [[], { any: "node[. ]?js" }],
        SDL2: [[], { any: "sdl2?" }],
        "SQL Server": [[], { any: "(?:(?:ms|microsoft) )?sql server|mssql" }],
        "Microsoft Azure": [[], { any: "(?:microsoft )?azure" }, "introductory coursework"],
        "Delta Lake": [[], { any: "delta (?:lake|tables?)" }],
        Caddy: [[], word("Caddy")],
        WebSockets: [[], { any: "web\\s?sockets?" }],
        "Agile Methodologies": [[], { any: "agile(?: methodolog(?:y|ies))?" }],
        "Statistical Data Analysis": [[], { any: "statistical (?:data )?analysis" }],
    };
    // Common technologies that are not on the résumé.
    const ABSENT = {
        Java: [], Haskell: [], PHP: [], Scala: [], Ruby: [], Angular: [], Svelte: [], Django: [], Laravel: [], GraphQL: [], MySQL: [], Cassandra: [],
        Kafka: [], RabbitMQ: [], Airflow: [], Snowflake: [], BigQuery: [], Hadoop: [], Tableau: [], Looker: [], Terraform: [], Ansible: [], Jenkins: [], TensorFlow: [], dbt: [],
        Go: [, { any: "golang", list: "Go" }],
        R: [, { list: "R" }],
        Rust: [, word("Rust")],
        Swift: [, word("Swift")],
        Flask: [, word("Flask")],
        Express: [, { any: "express[. ]?js", list: "Express" }],
        Vue: [, { any: "vue(?:[. ]?js)?" }],
        ".NET": [, { any: "(?:asp)?\\.net(?: core)?" }],
        "Ruby on Rails": [, { any: "(?:ruby on )?rails" }],
        "Spring Boot": [, { any: "spring (?:boot|framework)" }],
        "React Native": [],
        MongoDB: [, { any: "mongo(?:db)?" }],
        Elasticsearch: [, { any: "elastic\\s?search" }],
        "Google Cloud": [, { any: "google cloud(?: platform)?|gcp" }],
        Kubernetes: [, { any: "kubernetes|k8s" }],
        "scikit-learn": [, { any: "scikit-?learn|sklearn" }],
        AWS: [, { any: "aws|amazon web services" }, "though CloudVault, below, runs on it"],
    };

    // A name must stand alone. A version may follow it (C++17, HTML5), a web address may not.
    const START = "(?<![\\p{L}\\p{N}_])", END = "(?!\\d*[\\p{L}_]|\\.(?:com|org|io|net|dev|ai)\\b)";
    const BEFORE = "(?<=(?:^|[,;:/|(•·]|\\b(?:in|with|using|and|or|like|know))[ \\t]*(?:[-*][ \\t]+)?)";
    const AFTER = "(?=[ \\t]*(?:$|[,;/|)•·.])|[ \\t]+(?:and|or|programming|developers?|engineers?|language|experience|services|backend)\\b)";
    // Lower-case "react" counts only alone on a line, or in a list beside a name already found.
    const alone = name => `(?<=^[ \\t]*(?:[-*•][ \\t]*)?)${name}(?=[ \\t]*$)|(?<=\\0[ \\t]*[,;/|][ \\t]*)${name}|${name}(?=[ \\t]*[,;/|][ \\t]*\\0)`;
    let rules;
    // Built on the first check, because most visits never paste a job post.
    function build() {
        rules = [];
        for (const [name, [, how = {}]] of [...Object.entries(RESUME), ...Object.entries(ABSENT)]) {
            const any = how.any || (how.exact || how.list ? "" : name.replace(/[.+]/g, "\\$&").replace(/ /g, "\\s+"));
            if (any) rules.push([name, `${START}(?:${any})${END}`, "giu"]);
            if (how.exact) rules.push([name, `${START}(?:${how.exact})${END}`, "gu"]);
            if (how.list) rules.push([name, `${BEFORE}${START}${how.list}${AFTER}`, "gmu"]);
            if (how.loose) rules.push([name, `${START}(?:${alone(how.loose)})${END}`, "gmu", 1]);
        }
        // Longer names go first and are blanked out, so "SQL Server" is not also "SQL".
        rules.sort((a, b) => (a[3] || 0) - (b[3] || 0) || b[0].length - a[0].length);
        for (const rule of rules) rule[1] = new RegExp(rule[1], rule[2]);
    }

    function names(text) {
        if (!rules) build();
        const found = new Set();
        for (const [name, pattern] of rules) {
            text = text.replace(pattern, match => { found.add(name); return "\0".repeat(match.length); });
        }
        return found;
    }

    const panel = find("#skills"), sheet = find("#sheet .page"), [answer, summary] = panel.querySelectorAll(".verdict");
    const options = [...panel.querySelectorAll("[aria-pressed]")], job = find("#job"), found = panel.querySelector(".found");
    panel.hidden = false;

    function mark(places) {
        sheet.querySelectorAll("i").forEach(old => old.remove());
        // Marks multiply, so "Spark SQL" would darken under "Spark" and "SQL". Keep the outer one.
        places = places.filter(a => !places.some(b => b !== a && a[1] === b[1] && b[0] <= a[0] && a[2] <= b[2]));
        sheet.append(...places.map(([left, top, right, bottom], i) => {
            const item = document.createElement("i");
            item.style.cssText = `left:${(left - 1.7) / 6.12}%;top:${(top - .8) / 7.92}%;width:${(right - left + 3.4) / 6.12}%;height:${(bottom - top + 2.4) / 7.92}%;--i:${i * Math.min(1, 10 / places.length)}`;
            return item;
        }));
    }
    function ask(option) {
        const name = option.textContent;
        for (const each of options) each.setAttribute("aria-pressed", String(each === option));
        summary.replaceChildren();
        found.hidden = true;
        mark(RESUME[name]?.[0] || []);
        if (RESUME[name]) verdict(answer, "Allowed", "It’s in my profile.", "flag");
        else verdict(answer, "Refused", "It isn’t in my profile.", "miss");
    }
    function row(title, list, source) {
        const text = list.map(name => source[name][2] ? `${name} (${source[name][2]})` : name).join(", ");
        const item = document.createElement("div");
        item.append(Object.assign(document.createElement("dt"), { textContent: title }), Object.assign(document.createElement("dd"), { textContent: text }));
        return item;
    }
    find("#check-job").addEventListener("click", () => {
        const all = names(job.value);
        const allowed = Object.keys(RESUME).filter(name => all.has(name)), refused = Object.keys(ABSENT).filter(name => all.has(name));
        const first = allowed.filter(name => RESUME[name][0].length), second = allowed.filter(name => !RESUME[name][0].length);
        for (const each of options) each.setAttribute("aria-pressed", "false");
        answer.replaceChildren();
        mark(first.flatMap(name => RESUME[name][0]));
        found.hidden = !all.size;
        found.querySelector("dl").replaceChildren(
            ...first.length ? [row("Allowed, page 1", first, RESUME)] : [],
            ...second.length ? [row("Allowed, page 2", second, RESUME)] : [],
            ...refused.length ? [row("Refused", refused, ABSENT)] : []);
        if (!job.value.trim()) verdict(summary, "Waiting", "Paste a job post first.");
        else if (!all.size) verdict(summary, "Nothing found", "No name on my two lists is in this text.");
        else verdict(summary, "Checked", `${allowed.length} on my résumé, ${refused.length} not.`, "flag");
    });
    for (const option of options) option.addEventListener("click", () => ask(option));
    ask(options[0]);
}

// Codegraphify: the classes and arrows from the extension's own screenshot.
{
    const CLASSES = {
        // name: [x, y, phone x, phone y, uses]
        Receipt: [10, 9, 38, 6, []],
        OrderStore: [71, 9, 80, 6, []],
        EmailReceipt: [10, 50, 18, 30, ["Receipt"]],
        OrderService: [32, 50, 50, 47, ["Receipt", "OrderStore"]],
        Payment: [53, 50, 20, 64, []],
        PostgresStore: [73, 50, 81, 30, ["OrderStore"]],
        Cart: [94, 50, 84, 64, []],
        CardPayment: [34, 91, 23, 93, ["Payment"]],
        Checkout: [73, 91, 70, 93, ["Payment", "OrderService", "Cart"]]
    };
    const panel = find("#classes"), map = panel.querySelector(".map");
    const svg = map.querySelector("svg"), result = panel.querySelector(".verdict");
    const nodes = {};
    let chosen = "Receipt";
    panel.hidden = false;

    for (const [name, [x, y, mx, my]] of Object.entries(CLASSES)) {
        const node = Object.assign(document.createElement("button"), { type: "button", textContent: name });
        node.style.cssText = `--x:${x}%;--y:${y}%;--mx:${mx}%;--my:${my}%`;
        node.addEventListener("click", () => { chosen = name; draw(); });
        map.append(nodes[name] = node);
    }
    // Everything that uses the class, directly or through another class.
    function dependents(name, seen = new Set()) {
        for (const [other, entry] of Object.entries(CLASSES)) {
            if (entry[4].includes(name) && !seen.has(other)) {
                seen.add(other);
                dependents(other, seen);
            }
        }
        return seen;
    }
    function path(kind, d) {
        const item = document.createElementNS("http://www.w3.org/2000/svg", "path");
        item.setAttribute("class", kind);
        item.setAttribute("d", d);
        return item;
    }
    function draw() {
        const affected = dependents(chosen);
        const shapes = { off: [], on: [] };
        for (const [name, entry] of Object.entries(CLASSES)) {
            for (const target of entry[4]) {
                const a = nodes[name], b = nodes[target];
                const x1 = a.offsetLeft, y1 = a.offsetTop - a.offsetHeight / 2;
                const x2 = b.offsetLeft, y2 = b.offsetTop + b.offsetHeight / 2 + 9;
                const bend = (y1 - y2) / 2;
                const on = affected.has(name) && (target === chosen || affected.has(target)) ? "on" : "off";
                shapes[on].push(
                    path(on, `M${x1} ${y1}C${x1} ${y1 - bend} ${x2} ${y2 + bend} ${x2} ${y2}`),
                    path(`head ${on}`, `M${x2} ${y2 - 9}l-5.5 10h11z`));
            }
        }
        svg.replaceChildren(...shapes.off, ...shapes.on);
        for (const [name, node] of Object.entries(nodes)) {
            node.setAttribute("aria-pressed", String(name === chosen));
            node.classList.toggle("affected", affected.has(name));
        }
        const list = [...affected];
        const text = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0];
        const word = (tag, content) => Object.assign(document.createElement(tag), { textContent: content });
        if (list.length) result.replaceChildren("Changing ", word("b", chosen), " can affect ", word("strong", text), ".");
        else result.replaceChildren("Nothing here depends on ", word("b", chosen), ".");
    }
    new ResizeObserver(draw).observe(map);
    draw();
}

// AnkiNick-Mon and Digital Lawyer Diary: one change and back again.
{
    const match = find("#match"), learn = match.querySelector("button");
    learn.hidden = false;
    learn.addEventListener("click", () => {
        const ahead = learn.textContent === "Start again";
        match.querySelector(".bar").style.setProperty("--n", ahead ? 11 : 13);
        find("#cards").textContent = ahead ? "11 cards" : "13 cards";
        match.querySelector("[role=status]").textContent = ahead ? "Mina leads by one card." : "You lead by one card and take the first turn.";
        learn.textContent = ahead ? "Learn 2 more cards" : "Start again";
    });

    const diary = find("#diary"), move = diary.querySelector("button");
    move.hidden = false;
    move.addEventListener("click", () => {
        const moved = diary.classList.toggle("moved");
        diary.querySelector("[role=status]").textContent = moved
            ? "Hearing moved to Thursday, 11 February. Tell the client."
            : "Hearing on Monday, 8 February. Prepare case notes.";
        move.textContent = moved ? "Move back to Monday" : "Move to Thursday";
    });
}

// Ring DHT: node IDs are evenly spaced on a 5-bit ring. Each shortcut points
// 4, 8 or 16 positions ahead, wrapping at the end of the ring.
{
    const slider = find("#key"), route = find("#route");
    function shape(tag, attributes, label) {
        const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
        for (const [name, value] of Object.entries(attributes)) item.setAttribute(name, value);
        if (label !== undefined) item.textContent = label;
        route.append(item);
    }
    function point(id, radius = 105) {
        const angle = id * Math.PI / 16;
        return [160 + radius * Math.sin(angle), 145 - radius * Math.cos(angle)];
    }
    function lookup() {
        const key = slider.valueAsNumber, path = [0];
        let current = 0;
        while (current < key) {
            current += [16, 8, 4].find(step => current + step < key) || 4;
            path.push(current % 32);
        }
        find("#position").value = key;
        route.replaceChildren();
        shape("circle", { cx: 160, cy: 145, r: 105, fill: "none", stroke: "var(--rule)", "stroke-width": 2 });
        shape("polyline", { points: path.map(id => point(id).join(",")).join(" "), fill: "none", stroke: "var(--cobalt)", "stroke-width": 3 });
        const [x, y] = point(key, 133);
        shape("circle", { cx: x, cy: y, r: 6, fill: "var(--ink)" });
        for (let id = 0; id < 32; id += 4) {
            const [cx, cy] = point(id), used = path.includes(id);
            shape("circle", { cx, cy, r: 19, fill: id === path.at(-1) ? "var(--cobalt)" : used ? "var(--green)" : "var(--tint)" });
            shape("text", { x: cx, y: cy + 5, "text-anchor": "middle", fill: used ? "white" : "var(--ink)" }, id);
        }
        find("#hops").textContent = (path.length > 1 ? `Nodes ${path.slice(0, -1).join(", ")} then ${path.at(-1)}. ` : "") + `Stored at node ${path.at(-1)}.`;
    }
    slider.addEventListener("input", lookup);
    find(".ring").hidden = false;
    lookup();
}

// A link to a project such as #ring-dht opens its write-up.
function reveal() {
    const target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target instanceof HTMLDetailsElement) target.open = true;
}
addEventListener("hashchange", reveal);
reveal();

// Screenshots open in a dialog. Without JavaScript they open as image files.
const viewer = find("#viewer");
if (viewer.showModal) {
    const frame = viewer.querySelector(".frame");
    for (const link of document.querySelectorAll(".screenshot")) {
        link.setAttribute("aria-haspopup", "dialog");
        link.addEventListener("click", event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const image = link.querySelector("img").cloneNode();
            image.loading = "eager";
            frame.replaceChildren(image);
            viewer.showModal();
            frame.scrollTo(0, 0);
        });
    }
    viewer.addEventListener("click", event => { if (event.target === viewer) viewer.close(); });
}

const copy = find("#copy");
if (navigator.clipboard?.writeText) {
    copy.parentElement.hidden = false;
    copy.setAttribute("aria-live", "polite");
    copy.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText("zainnawaz755@gmail.com");
            copy.textContent = "Copied";
        } catch {
            copy.textContent = "Couldn’t copy. Select the address above.";
        }
        setTimeout(() => { copy.textContent = "Copy address"; }, 2000);
    });
}
