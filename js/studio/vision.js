// The on-device models that tell what is where in a picture. Loaded once, when first needed.

const finders = new Map();

/** @param {string} model file name in vendor/mediapipe */
export function loadFinder(model) {
  if (!finders.has(model)) {
    const loading = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import('../../vendor/mediapipe/vision_bundle.mjs');
      const root = new URL('../../vendor/mediapipe/', import.meta.url);
      const files = await FilesetResolver.forVisionTasks(root.href.replace(/\/$/, ''));
      return ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: new URL(model, root).href, delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    })();
    loading.catch(() => finders.delete(model));
    finders.set(model, loading);
  }
  return finders.get(model);
}
