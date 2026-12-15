// Packs a clean manifest for every published graphkit package.
//
// `scripts` and `devDependencies` describe how this repository builds and
// tests a package; they are not part of the installed package contract, so
// they are removed from the manifest inside the packed tarball only. The
// manifest in the repository is not changed.
module.exports = {
  name: 'clean-manifest',
  factory: () => ({
    hooks: {
      beforeWorkspacePacking(_workspace, manifest) {
        if (manifest.name !== '@beehexa/graphkit' && !manifest.name?.startsWith('@beehexa/graphkit.')) return;
        delete manifest.scripts;
        delete manifest.devDependencies;
      },
    },
  }),
};
