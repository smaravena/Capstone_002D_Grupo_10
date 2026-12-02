# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Eliminación de usuarios

La aplicación elimina los usuarios mediante la Edge Function `eliminar-usuario`. Esta ejecuta el RPC existente, que conserva las validaciones de trabajos y pedidos, y luego elimina la cuenta de Supabase Auth con privilegios de servidor. No agregues `SUPABASE_SERVICE_ROLE_KEY` a las variables `VITE_*` ni al frontend.

Para desplegarla en el proyecto Supabase:

```sh
supabase link --project-ref <id-del-proyecto>
supabase functions deploy eliminar-usuario
```

La función usa las variables de entorno estándar que Supabase proporciona a Edge Functions (`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`). La solicitud verifica la sesión y exige el rol `admin`.

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
