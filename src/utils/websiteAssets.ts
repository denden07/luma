import type { WebsiteAsset, WebsiteAssetUsage, WebsiteDocument } from '../services/websiteService';

export const assetsForInvitationSection = (
  assets: WebsiteAsset[],
  usage: WebsiteAssetUsage,
  storyPaths: string[],
  galleryPaths: string[],
  sharePath: string,
): WebsiteAsset[] => assets.filter(asset => {
  if (asset.asset_usage !== null) return asset.asset_usage === usage;
  const path = asset.storage_path;
  const inStory = storyPaths.includes(path);
  const inGallery = galleryPaths.includes(path);
  const inShare = sharePath === path;
  if (usage === 'story') return inStory;
  if (usage === 'share') return inShare;
  if (usage === 'seal' || usage === 'background' || usage === 'music') return false;
  return inGallery || (!inStory && !inShare);
});

export const removeInvitationAssetReferences = (document: WebsiteDocument, path: string): WebsiteDocument => ({
  ...document,
  theme: {
    ...document.theme,
    ...(document.theme.background_photo_path === path ? { background_photo_path: '' } : {}),
    ...(document.theme.music_path === path ? { music_path: '' } : {}),
  },
  sections: document.sections.map(section => {
    if (section.type === 'gallery' || section.type === 'story') {
      const paths = Array.isArray(section.content.photo_paths)
        ? section.content.photo_paths.filter((item): item is string => typeof item === 'string' && item !== path)
        : [];
      return { ...section, content: { ...section.content, photo_paths: paths } };
    }
    if (section.type === 'hero' && (section.content.share_image_path === path || section.content.seal_image_path === path)) {
      return { ...section, content: {
        ...section.content,
        ...(section.content.share_image_path === path ? { share_image_path: '' } : {}),
        ...(section.content.seal_image_path === path ? { seal_image_path: '' } : {}),
      } };
    }
    return section;
  }),
});
