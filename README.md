# FacturADA (front)

## Levantar en local

Cada bloque va en su propia terminal y se queda abierto. Orden: base, backend, front.

**1. Base: Redis, tiempo real (`:9000`) y tareas**

```bash
cd ~/frappe-bench
bench start
```

**2. Backend (`:8002`)**

```bash
cd ~/frappe-bench
bench --site facturada_core_simple_test serve --port 8002
```

El `--site` es obligatorio: sin él responde otro sitio y el login da 401 aunque la clave sea correcta.

**3. Front (`:4200`)**

```bash
cd ~/front-restaurante2025
npm install   # solo la primera vez o si cambió package.json
npx ng serve --host 0.0.0.0 --port 4200 --proxy-config src/proxy.conf.json
```

Abrir <http://localhost:4200>, o `http://<IP de este equipo>:4200` desde otro equipo o celular de la red.

### Después de bajar cambios del backend

```bash
cd ~/frappe-bench
bench --site facturada_core_simple_test migrate
```

Sin esto fallan las pantallas que usan campos nuevos.

### Con contabilidad (sitio piloto)

Con `bench start` ya abierto, en dos terminales:

```bash
cd ~/frappe-bench
bench --site facturada_erpnext_pilot.localhost serve --port 8004
```

```bash
cd ~/front-restaurante2025
npx ng serve --host 0.0.0.0 --port 4211 --proxy-config src/proxy.conf.pilot.json
```

Abrir <http://localhost:4211>. Este sitio se migra aparte:
`bench --site facturada_erpnext_pilot.localhost migrate`.

### Servicio del SRI (solo para emitir comprobantes, `:8090`)

```bash
cd ~/services/sri-service
npm install   # solo la primera vez
npm run dev
```

El ambiente (Pruebas o Producción) lo define cada empresa en Configuración: en local, usar siempre Pruebas.

### Si algo no levanta

| Síntoma | Qué revisar |
| --- | --- |
| «Port already in use» | Ya está corriendo. Ver quién usa el puerto: `ss -ltnp \| grep 8002` |
| Login da 401 con la clave correcta | El backend se abrió sin `--site` |
| Error 502/504 o «ECONNREFUSED» en `/api` | Falta el backend (paso 2) |
| No llegan pedidos ni avisos en vivo | Falta `bench start` (paso 1) |
| «Unknown column…» | Falta `migrate` en ese sitio |

---

## Plantilla original (angular-tailwind)

<p align="center">
    <a href="https://github.com/luciano-work/angular-tailwind/stargazers">
        <img height= "24" src="https://img.shields.io/github/stars/luciano-work/angular-tailwind?colorA=1e1e28&colorB=c9cbff&style=for-the-badge">
    </a>
    <a href="https://github.com/luciano-work/angular-tailwind/issues">
        <img height= "24" src="https://img.shields.io/github/issues/luciano-work/angular-tailwind?colorA=1e1e28&colorB=f7be95&style=for-the-badge">
    </a>
    <a href="https://github.com/luciano-work/angular-tailwind/contributors">
        <img height= "24" src="https://img.shields.io/github/contributors/luciano-work/angular-tailwind?colorA=1e1e28&colorB=b1e1a6&style=for-the-badge">
    </a>
</p>

#### Motivation

For me, the best strategy for learning new skills is to practice. I have created this project to learn more about Tailwind CSS using my favorite framework (Angular). I have to tell you, Tailwind is amazing!

<b><img src="https://cdn-icons-png.flaticon.com/512/6897/6897039.png" width="14"/> The project is not finished yet!</b>

See [Demo](https://at.lanno.dev) page.

<p>
  <img alt="Preview" src="src/assets/preview/preview.gif">
</p>

#### Versions

<a href="https://angular.io"><img height= "24" src= "https://img.shields.io/badge/Angular 19-DD0031?style=for-the-badge&logo=angular&logoColor=white"></a> <a href="https://tailwindcss.com"><img height= "24" src= "https://img.shields.io/badge/Tailwind 4-0ea5e9?style=for-the-badge&logo=tailwind-css&logoColor=white"></a>

#### Features

- [x] Sidebar
- [x] Dark Theme
- [x] Navbar
- [x] Footer
- [x] Auth Module
- [x] Dashboard Module
- [x] Standalone components
- [x] Angular Signals
- [x] Multi Theme
- [x] Tests E2E
- [x] RTL support
- [ ] Guards
- [ ] Animations
- [ ] Jasmine tests

#### Commands

| command                   | What it does?                                 |
| ------------------------- | :-------------------------------------------- |
| `npm start`               | Starts the server in dev mode                 |
| `npm run lint`            | Runs ESLint on project                        |
| `npm run prettier`        | Runs prettier on entire src folder            |
| `npm run prettier:verify` | Runs prettier-check and throws error if fails |
| `npm run prettier:staged` | Runs prettier on only staged (changed) files  |
| `npm run test:e2e`        | Runs playwright e2e test with UI              |

#### Dependencies

| Package            | What it does?                                                                               | Link                                                   |
| ------------------ | :------------------------------------------------------------------------------------------ | :----------------------------------------------------- |
| `angular-svg-icon` | Provides a means to inline SVG files to allow for them to be easily styled by CSS and code. | [Here](https://www.npmjs.com/package/angular-svg-icon) |
| `apexcharts`       | Modern & Interactive Open-source Charts                                                     | [Here](https://www.npmjs.com/package/apexcharts)       |
| `ng-apexcharts`    | Angular wrapper for ApexCharts to build interactive visualizations in Angular.              | [Here](https://www.npmjs.com/package/ng-apexcharts)    |

#### Dev Dependencies

| Package                       | What it does?                                                                                            | Link                                                              |
| ----------------------------- | :------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| `prettier`                    | An opinionated code formatter                                                                            | [Here](https://www.npmjs.com/package/prettier)                    |
| `prettier-plugin-tailwindcss` | A Prettier plugin for Tailwind CSS that automatically sorts classes based on our recommended class order | [Here](https://www.npmjs.com/package/prettier-plugin-tailwindcss) |
| `tailwind-scrollbar`          | Tailwind plugin for styling scrollbars.                                                                  | [Here](https://www.npmjs.com/package/tailwind-scrollbar)          |
| `tailwindcss`                 | A utility-first CSS framework for rapidly building custom user interfaces.                               | [Here](https://www.npmjs.com/package/tailwindcss)                 |

#### Icons and Patterns

This project use [Hero Icons](https://heroicons.com/) , [Hero Patterns](https://heropatterns.com/) and [Popsys illustrations](https://popsy.co/)

#### Sponsors ❤️

Check out our awesome sponsors!

[<img src="https://avatars.githubusercontent.com/u/19482926?v=4" width="60">](https://github.com/jhonnygarcia)
[<img src="https://avatars.githubusercontent.com/u/44730111?v=4" width="60">](https://github.com/ramses-i)
[<img src="https://avatars.githubusercontent.com/u/67803716?v=4" width="60">](https://github.com/walteribanez555)

### Repo Activity

![Alt](https://repobeats.axiom.co/api/embed/75671ffcba2d7e21fb5ceb8e32598fb8335cfa20.svg 'Repobeats analytics image')

#### Disclaimer

The Tailwind name and logos are trademarks of Tailwind Labs Inc.
The Angular name and logos are trademarks of Google.
