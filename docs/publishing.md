# Publish a plugin

Nodi lists community plugins in **Plugins** with the label **Unreviewed** and the GitHub
repository's star count. The list updates about every 30 minutes.

## Prepare the repository

1. Make your GitHub repository public and add the topic `nodi-plugin`.
2. Put a [manifest](package.md#manifest) at the repository root or one directory below it.
   Each `manifest.json` defines one plugin. For several plugins, use separate directories
   such as `photos/manifest.json` and `tags/manifest.json` to keep their files in separate zips.
3. Start each `id` with the GitHub account or organization that owns the repository.
   The part before the first dot must match the account name in lowercase.
   For example, use `acme.photos` for a plugin in `Acme/plugins`.

**Plugins** reads the following files from the release tag. Commit them before you tag the release.

| File in the plugin directory | What people see |
|---|---|
| `manifest.json` | Name, description, category, author, version and permissions |
| File named by `icon` in the manifest | Plugin icon |
| [`README.md`](package.md#introducing-your-plugin) | An introduction to the plugin |
| `.screenshots/` | PNG, JPG and WebP images in filename order |

[`nodi plugin pack`](commands.md#commands) leaves `.screenshots/` out of the zip.

## Publish a release

Use the full `id` and `version` from the manifest for both names.

| Name | Format | Example |
|---|---|---|
| Git tag | `<id>-v<version>` | `acme.photos-v1.2.0` |
| Release asset | `<id>-<version>.zip` | `acme.photos-1.2.0.zip` |

### With GitHub Actions

Projects made with `nodi plugin create` already include `.github/workflows/publish-plugin.yml`.
For other projects, copy [publish-plugin.yml](../examples/publish-plugin.yml) there.
The workflow runs `go run build.go` if the repository root contains `build.go`, as it does
for the `go` and `native` templates. For a different build, adapt the commented example
to compile each program listed under `backend.main` or the WebAssembly file.
Commit the workflow and your plugin, then push the tag.

```sh
git tag acme.photos-v1.2.0
git push origin acme.photos-v1.2.0
```

The workflow packs the matching plugin and creates a GitHub release with the zip attached.
It fails unless exactly one manifest matches the tag's ID and version.

### By hand

Build any backend that needs compiling. From the repository root, pack the plugin and
push the tag. Use `.` in place of `photos` for a plugin at the root.

```sh
nodi plugin pack photos -o ../acme.photos-1.2.0.zip
git tag acme.photos-v1.2.0
git push origin acme.photos-v1.2.0
```

On GitHub, create a release for that tag, attach the zip and publish it.

## If the plugin is missing

- Check that the repository is public and has the topic `nodi-plugin`.
- Open the tag on GitHub. Check the manifest location, ID prefix, version and icon file.
- Check the tag and zip names against the table above. Run `nodi plugin pack` on the tagged files
  to check the package.
- Check that the release is published. Nodi uses the highest version with the matching zip
  and skips drafts and pre-releases.

## Update or unlist a plugin

To publish an update, keep the ID, increase `version`, commit the changes and publish a new
release. This also applies to changes to the icon, introduction or screenshots.

To unlist every plugin in the repository, remove the `nodi-plugin` topic. To unlist just one,
mark all its releases as pre-releases. If you change only the newest release, an older version
can appear instead.
