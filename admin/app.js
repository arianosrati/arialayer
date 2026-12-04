(() => {
  const notice = document.getElementById("offlineNotice");
  const showConnection = () => { notice.hidden = navigator.onLine; };
  window.addEventListener("online", showConnection);
  window.addEventListener("offline", showConnection);
  showConnection();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/admin/sw.js", {scope: "/admin/"}).catch(() => {});
  }
})();
