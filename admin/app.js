(() => {
  const install = document.getElementById("install");
  const guide = document.getElementById("installGuide");
  const displayMode = window.matchMedia("(display-mode: standalone)");
  const offline = document.getElementById("offlineNotice");
  let installPrompt = null;
  let installed = false;

  function updateInstallButton() {
    install.hidden = installed || displayMode.matches || navigator.standalone === true;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    updateInstallButton();
  });

  window.addEventListener("appinstalled", () => {
    installed = true;
    installPrompt = null;
    if (guide.open) guide.close();
    updateInstallButton();
  });
  displayMode.addEventListener?.("change", updateInstallButton);
  updateInstallButton();

  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  document.getElementById("iosInstructions").hidden = !ios;
  document.getElementById("browserInstructions").hidden = ios;

  install.addEventListener("click", async () => {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      try {
        await prompt.prompt();
        await prompt.userChoice;
        return;
      } catch {
        // A prompt can expire if the browser installed the app elsewhere.
      }
    }
    if (!guide.open) guide.showModal();
  });

  function updateConnection() {
    offline.hidden = navigator.onLine;
  }
  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  updateConnection();

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/admin/sw.js", {scope: "/admin/", updateViaCache: "none"})
      .catch(() => { /* The online panel also works without offline support. */ });
  }
})();
