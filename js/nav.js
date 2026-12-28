function renderHomeButton(contenedor = null) {
  const link = document.createElement("a");
  link.href = "index.html";
  link.textContent = "HOME";
  link.setAttribute("aria-label", "Ir al inicio");

  Object.assign(link.style, {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "10px 16px",
    backgroundColor: "#1e293b",
    color: "#f8fafc",
    border: "1px solid #475569",
    borderRadius: "8px",
    textDecoration: "none",
    fontWeight: "600",
    fontSize: "14px",
    cursor: "pointer"
  });

  if (contenedor) {
    const target = typeof contenedor === "string"
      ? document.querySelector(contenedor)
      : contenedor;
    if (target) {
      target.prepend(link);
      return;
    }
  }

  Object.assign(link.style, {
    position: "fixed",
    left: "12px",
    bottom: "12px",
    zIndex: "9999",
    boxShadow: "0 4px 12px rgba(0,0,0,0.35)"
  });
  document.body.appendChild(link);
}

window.renderHomeButton = renderHomeButton;