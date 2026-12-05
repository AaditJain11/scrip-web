/** Accessible in-page confirmation dialog (W14, Section 6.4 — never window.confirm). */

/**
 * Show an in-page modal confirmation dialog and resolve true (confirm) or false (cancel).
 * @param {{title: string, message: string, confirmLabel?: string, cancelLabel?: string}} opts
 * @returns {Promise<boolean>}
 */
export function showConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");

    const card = document.createElement("div");
    card.className = "card modal-card";

    const heading = document.createElement("h2");
    heading.className = "pick-title";
    heading.textContent = title;

    const body = document.createElement("p");
    body.textContent = message;

    const row = document.createElement("div");
    row.className = "btn-row";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = cancelLabel;

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "btn btn-primary";
    okBtn.textContent = confirmLabel;

    let done = false;
    function finish(answer) {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(answer);
    }

    function onKey(ev) {
      if (ev.key === "Escape") {
        finish(false);
      }
    }

    cancelBtn.addEventListener("click", () => finish(false));
    okBtn.addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) finish(false);
    });
    document.addEventListener("keydown", onKey);

    row.append(okBtn, cancelBtn);
    card.append(heading, body, row);
    backdrop.append(card);
    document.body.append(backdrop);
    okBtn.focus();
  });
}
