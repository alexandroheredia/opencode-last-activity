

# opencode-last-activity

Plugin TUI para OpenCode que muestra un indicador de última actividad relativo en `session_prompt_right` para que puedas saber si la sesión actual está activa, esperando, reintentando o posiblemente estancada.

## Demo

https://github.com/user-attachments/assets/8dccc64a-ed73-4582-b981-beead5537dc5

## Características

- muestra `active now` mientras se está realizando trabajo
- muestra `last activity 8s ago` cuando la sesión está inactiva
- muestra `waiting on permission` y `waiting on question` cuando la entrada está bloqueada
- muestra `possibly stalled 2m ago` cuando la sesión permanece ocupada sin actividad reciente
- modo compacto opcional para diseños de prompt más ajustados

## Instalación

Instala el paquete con OpenCode:

```sh
opencode plugin @alexandroheredia/opencode-last-activity
```

Luego, cierra y reinicia OpenCode.

## Configuración manual

Si prefieres editar `tui.json` directamente:

```json
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": [
    [
      "@alexandroheredia/opencode-last-activity",
      {
        "compact": false,
        "activeWindowMs": 5000,
        "stalledWindowMs": 60000
      }
    ]
  ]
}
```

## Opciones

| Opción            | Tipo      | Predeterminado | Descripción                                                           |
| ----------------- | --------- | -------------- | --------------------------------------------------------------------- |
| `compact`         | `boolean` | `false`        | Utiliza etiquetas más cortas como `active`, `2m ago` y `stalled 2m ago`. |
| `activeWindowMs`  | `number`  | `5000`         | Umbral de antigüedad que aún se considera activo.                      |
| `stalledWindowMs` | `number`  | `60000`        | Umbral de antigüedad para cambiar una sesión ocupada a estancada.      |

Si `stalledWindowMs` se configura con un valor inferior a `activeWindowMs`, el plugin lo ajusta automáticamente por encima de la ventana activa para mantener las etiquetas coherentes.

## Ejemplos de etiquetas

Modo completo:

- `active now`
- `last activity just now`
- `waiting on permission`
- `waiting on question`
- `retrying 12s ago`
- `possibly stalled 3m ago`

Modo compacto:

- `active`
- `just now`
- `permission`
- `question`
- `retry 12s ago`
- `stalled 3m ago`

## Contribuciones

La configuración de desarrollo y las notas de pruebas locales se encuentran en [`CONTRIBUTING.md`](./CONTRIBUTING.md).
