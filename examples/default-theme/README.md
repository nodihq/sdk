# Default Theme

This example contains Nodi's complete default theme in both light (`Default Light`, in
`themes/light.json`) and dark (`Default Dark`, in `themes/dark.json`) modes, with every supported
token listed explicitly.

Use it as a reference to copy and edit. In your own theme, include only the tokens you want to
change—any token you omit uses Nodi's default, and many tokens automatically follow base tokens
such as `surface`, `text`, and `accent` through `var()` references.

```sh
nodi plugin pack examples/default-theme -o default-theme.zip
nodi plugin dev examples/default-theme
```

Select **Default Light** or **Default Dark** under **Settings → Appearance → Theme**, or in
**Plugins → Themes**.

See [Themes](../../docs/themes.md) and [Theme tokens](../../docs/theme-tokens.md) for the full
specification.
