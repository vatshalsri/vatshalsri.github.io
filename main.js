// Theme: follows the system setting unless the visitor picks Light or Dark.
// The choice is saved; picking System clears it. The System option shows
// which mode the system is currently using.
(function () {
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const systemLabel = document.getElementById("system-mode");
  const radios = document.querySelectorAll('.theme-switch input[name="theme"]');

  function saved() {
    try {
      const v = localStorage.getItem("theme");
      return v === "light" || v === "dark" ? v : "system";
    } catch (e) {
      return "system";
    }
  }

  function apply() {
    const choice = saved();
    const system = systemDark.matches ? "dark" : "light";
    const theme = choice === "system" ? system : choice;
    if (systemLabel) systemLabel.textContent = `(${system})`;
    radios.forEach((r) => { r.checked = r.value === choice; });
    if (root.dataset.theme !== theme) {
      root.dataset.theme = theme;
    }
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
  }

  radios.forEach((r) =>
    r.addEventListener("change", () => {
      try {
        if (r.value === "system") localStorage.removeItem("theme");
        else localStorage.setItem("theme", r.value);
      } catch (e) {
        root.dataset.theme = r.value === "system" ? (systemDark.matches ? "dark" : "light") : r.value;
      }
      apply();
    })
  );
  systemDark.addEventListener("change", apply);
  apply();
})();

// Contact form: checks the fields, then sends them through FormSubmit, which
// emails them to the address in the form's action. Without JavaScript the form
// still posts normally and FormSubmit shows its own thank-you page.
(function () {
  const form = document.getElementById("contact-form");
  const status = document.getElementById("form-status");
  if (!form || !window.fetch) return;
  const submit = form.querySelector('button[type="submit"]');
  const endpoint = form.action.replace("formsubmit.co/", "formsubmit.co/ajax/");

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = "form-status" + (kind ? " " + kind : "");
  }

  function check() {
    let firstBad = null;
    form.querySelectorAll("[required]").forEach((el) => {
      const bad = !el.value.trim() || (el.type === "email" && !el.checkValidity());
      el.setAttribute("aria-invalid", bad ? "true" : "false");
      if (bad && !firstBad) firstBad = el;
    });
    return firstBad;
  }

  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") check();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bad = check();
    if (bad) {
      const name = form.querySelector(`label[for="${bad.id}"]`).textContent.trim().toLowerCase();
      setStatus(bad.type === "email" && bad.value.trim()
        ? "Enter a valid email address."
        : `Fill in your ${name} to send.`, "error");
      bad.focus();
      return;
    }

    const data = new FormData(form);
    // Join the help-area checkboxes into one readable line.
    const help = data.getAll("help");
    data.delete("help");
    data.append("help", help.length ? help.join(", ") : "Not specified");
    data.set("_replyto", data.get("email"));

    submit.disabled = true;
    setStatus("Sending…");
    // The mail relay can be slow: reassure after a few seconds, give up after a limit.
    const SLOW_MS = 4000;
    const GIVE_UP_MS = 30000;
    const abort = new AbortController();
    const slowTimer = setTimeout(() => setStatus("Still sending. This can take up to half a minute…"), SLOW_MS);
    const giveUpTimer = setTimeout(() => abort.abort(), GIVE_UP_MS);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: data,
        signal: abort.signal,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.success === "false" || body.success === false) throw new Error(body.message || res.status);
      form.reset();
      form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
      setStatus("Message sent. I'll reply within a week.", "ok");
    } catch (err) {
      setStatus(err.name === "AbortError"
        ? "Sending is taking too long. Try again in a minute, or message me on LinkedIn."
        : "Your message didn't send. Check your connection and try again, or message me on LinkedIn.", "error");
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(giveUpTimer);
      submit.disabled = false;
    }
  });
})();
