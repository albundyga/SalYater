# SalYater

Sistema de cotización y facturación en línea, servido como una aplicación
estática con módulos JavaScript del navegador.

## Desarrollo local

Use Node.js 18 o posterior para ejecutar las pruebas:

```sh
npm test
```

Para abrir la aplicación, sírvala por HTTP desde la raíz del repositorio, por
ejemplo:

```sh
python3 -m http.server 8000
```

Luego visite `http://localhost:8000`. La aplicación necesita conectividad con
Supabase para cargar o guardar datos; las pruebas unitarias no requieren
conexión ni dependencias externas.
