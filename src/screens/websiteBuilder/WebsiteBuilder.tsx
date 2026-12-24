import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Globe2, LayoutTemplate, LoaderCircle, Monitor, Plus, Smartphone, Tablet, Trash2, Waves, X } from 'lucide-react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import { deleteEventCover, getEventsByHostCode, getPhotoUrl, uploadEventCover } from '../../services/dataService';
import type { Event } from '../../services/dataService';
import { createWebsiteDraft, deleteWebsiteAsset, ensureWebsiteSections, getEventWebsite, getWebsiteAssets, invitationTexture, invitationTextureStrength, INVITATION_TEXTURE_OPTIONS, publishEventWebsite, saveEventWebsite, uploadWebsiteAsset, uploadWebsiteMusic } from '../../services/websiteService';
import { invitationSlug, invitationSlugTitle, slugifyInvitationName } from '../../utils/invitationSlug';
import { invitationSectionLabel, invitationWaveDivider } from '../../utils/invitationSections';
import { invitationTimeline } from '../../utils/invitationTimeline';
import { HEART_GALLERY_PHOTO_LIMIT, invitationGalleryLayout, invitationGalleryPhotoLimit } from '../../utils/invitationGallery';
import { INVITATION_FONT_OPTIONS, MAX_FONT_SIZE, MIN_FONT_SIZE, invitationFontSize, sectionTypography } from '../../utils/invitationTypography';
import type { SectionTypography } from '../../utils/invitationTypography';
import type { TimelineEntry } from '../../utils/invitationTimeline';
import { invitationColors } from '../../utils/invitationColors';
import { DEFAULT_ENTRANCE_HEADING, invitationEntranceEffect, invitationSeal, invitationSealFont } from '../../utils/invitationEntrance';
import { countdownInputValue, countdownTarget } from '../../utils/invitationCountdown';
import { assetsForInvitationSection, removeInvitationAssetReferences } from '../../utils/websiteAssets';
import { ImageOptimizationError, optimizeInvitationImage } from '../../utils/optimizeInvitationImage';
import type { InvitationColor } from '../../utils/invitationColors';
import type { WebsiteAsset, WebsiteAssetUsage } from '../../services/websiteService';
import type { WebsiteDocument, WebsiteSection, WebsiteTemplateId } from '../../services/websiteService';
import { getHostCode } from '../../utils/hostAuth';
import { copyTextToClipboard } from '../../utils/clipboard';
import { useInvitationNotice } from '../../components/useInvitationNotice';
import templateSampleImage from '../../assets/images/pwa_camera_assets/example-filter-photo.jpg';
import InvitationDocument from './InvitationDocument';
import { InvitationEntrance, InvitationSeal } from './InvitationEntrance';
import { ScrollCelebration } from './PublicInvitation';
import Modal from '../../components/Modal';
import './WebsiteBuilder.css';

type EntourageGroup = { id: string; title: string; members: string[] };

const defaultEntourageGroups = (): EntourageGroup[] => [
  { id: 'sponsors', title: 'Sponsors', members: [] },
  { id: 'bridesmaids', title: 'Bridesmaids', members: [] },
  { id: 'groomsmen', title: 'Groomsmen', members: [] },
  { id: 'flower-girls', title: 'Flower Girls', members: [] },
];

const entourageGroups = (content: Record<string, unknown> | undefined): EntourageGroup[] => {
  if (Array.isArray(content?.groups)) {
    const groups = content.groups.filter((group): group is Record<string, unknown> => typeof group === 'object' && group !== null).map(group => ({
      id: typeof group.id === 'string' ? group.id : crypto.randomUUID(),
      title: typeof group.title === 'string' ? group.title : 'Wedding Party',
      members: Array.isArray(group.members) ? group.members.filter((member): member is string => typeof member === 'string') : [],
    }));
    if (groups.length > 0) return groups;
  }
  return defaultEntourageGroups();
};

const AttirePaletteFields = ({ id, label, colors, onChange }: { id: string; label: string; colors: InvitationColor[]; onChange: (colors: InvitationColor[]) => void }) => (
  <div className="website-attire-palette">
    <span className="website-detail-heading">{label}</span>
    {colors.map((color, index) => <div className="website-attire-color" key={index}>
      <label htmlFor={`${id}-color-${index}`}>Color {index + 1}
        <input id={`${id}-color-${index}`} type="color" value={color.hex} onChange={input => onChange(colors.map((current, position) => position === index ? { ...current, hex: input.target.value } : current))} />
      </label>
      <label htmlFor={`${id}-color-name-${index}`}>Name (optional)
        <input id={`${id}-color-name-${index}`} value={color.name} onChange={input => onChange(colors.map((current, position) => position === index ? { ...current, name: input.target.value } : current))} maxLength={40} placeholder="e.g. Sage" />
      </label>
      <button type="button" onClick={() => onChange(colors.filter((_, position) => position !== index))} aria-label={`Remove ${label} color ${index + 1}`}><Trash2 size={16} aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="add-entourage-group" disabled={colors.length >= 6} onClick={() => onChange([...colors, { hex: '#8a9b79', name: '' }])}><Plus size={16} aria-hidden="true" /> Add color to {label.toLowerCase()}</button>
  </div>
);

export const PhotoUploadLabel = ({ uploading, label }: { uploading: boolean; label: string }) => (
  <span role={uploading ? 'status' : undefined}>
    {uploading && <LoaderCircle size={16} aria-hidden="true" />}
    {uploading ? 'Preparing and uploading image...' : label}
  </span>
);

const FontSizeControl = ({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) => (
  <label className="website-font-size">{label} <span aria-hidden="true">{value}%</span>
    <input type="range" min={MIN_FONT_SIZE} max={MAX_FONT_SIZE} step={5} value={value} onChange={event => onChange(Number(event.target.value))} />
  </label>
);

const EditorGroup = ({ title, children, defaultOpen = false, detailsRef }: { title: string; children: ReactNode; defaultOpen?: boolean; detailsRef?: RefObject<HTMLDetailsElement | null> }) => (
  <details className="website-editor-group" open={defaultOpen} ref={detailsRef}>
    <summary>{title}<ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="website-editor-group-content">{children}</div>
  </details>
);

const SectionTypographyControls = ({ section, theme, label, onChange }: {
  section: WebsiteSection | undefined;
  theme: WebsiteDocument['theme'] | undefined;
  label: string;
  onChange: (id: string, value: SectionTypography) => void;
}) => {
  if (!section || !theme) return null;
  const typography = sectionTypography(section, theme);
  const update = (patch: Partial<SectionTypography>) => onChange(section.id, { ...typography, ...patch });
  return <fieldset className="website-section-typography">
    <legend>{label} typography</legend>
    <label className="website-typography-toggle"><input type="checkbox" checked={!typography.custom} onChange={event => update({ custom: !event.target.checked })} /> Use global typography</label>
    {typography.custom && <>
      {section.type !== 'closing' && <>
        <label>Heading font
          <select value={typography.heading_font} onChange={event => {
            const option = INVITATION_FONT_OPTIONS.find(item => item.id === event.target.value);
            if (option) update({ heading_font: option.id });
          }}>{INVITATION_FONT_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select>
        </label>
        <FontSizeControl label="Heading size" value={typography.heading_size} onChange={heading_size => update({ heading_size })} />
      </>}
      <label>Detail / subsection font
        <select value={typography.detail_font} onChange={event => {
          const option = INVITATION_FONT_OPTIONS.find(item => item.id === event.target.value);
          if (event.target.value === 'default') update({ detail_font: 'default' });
          else if (option) update({ detail_font: option.id });
        }}><option value="default">Template default</option>{INVITATION_FONT_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select>
      </label>
      <FontSizeControl label="Detail / subsection size" value={typography.detail_size} onChange={detail_size => update({ detail_size })} />
    </>}
  </fieldset>;
};

const WebsiteBuilder = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const { success: notifySuccess, error: notifyError } = useInvitationNotice();
  const [event, setEvent] = useState<Event | null>(null);
  const [document, setDocument] = useState<WebsiteDocument | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isDirty, setIsDirty] = useState(false);
  const [slug, setSlug] = useState('');
  const [hasEditedSlug, setHasEditedSlug] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'tablet' | 'mobile'>('mobile');
  const [previewOpened, setPreviewOpened] = useState(false);
  const [previewReplay, setPreviewReplay] = useState(0);
  const [previewElement, setPreviewElement] = useState<HTMLDivElement | null>(null);
  const [isEditorCollapsed, setIsEditorCollapsed] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isRemovingCover, setIsRemovingCover] = useState(false);
  const [websiteAssets, setWebsiteAssets] = useState<WebsiteAsset[]>([]);
  const [uploadingAssetUsage, setUploadingAssetUsage] = useState<Exclude<WebsiteAssetUsage, 'share' | 'music'> | null>(null);
  const [isUploadingMusic, setIsUploadingMusic] = useState(false);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<WebsiteAsset | null>(null);
  const [previewedGalleryAsset, setPreviewedGalleryAsset] = useState<WebsiteAsset | null>(null);
  const [isCoverPreviewOpen, setIsCoverPreviewOpen] = useState(false);
  const [isEnvelopePreviewOpen, setIsEnvelopePreviewOpen] = useState(false);
  const revision = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSave = useRef<{ revision: number; promise: Promise<void> } | null>(null);
  const backgroundGroupRef = useRef<HTMLDetailsElement>(null);
  const editorHeadingRef = useRef<HTMLHeadingElement>(null);
  const livePreviewRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (isDirty || isUploadingMusic) && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (error) notifyError(error);
  }, [error, notifyError]);

  const markDirty = () => {
    revision.current += 1;
    setIsDirty(true);
    setSaveState('idle');
  };

  const goToBuilderSection = (target: HTMLElement | null) => {
    if (!target) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    target.scrollIntoView({ behavior, block: 'start' });
    target.focus({ preventScroll: true });
  };

  const saveDraft = useCallback(async (draft: WebsiteDocument, snapshot: number) => {
    const hostCode = getHostCode();
    if (!eventId || !hostCode) {
      setSaveState('error');
      throw new Error('Host access is required to save this invitation.');
    }
    setSaveState('saving');
    let pending = pendingSave.current;
    if (!pending || pending.revision !== snapshot) {
      const promise = saveQueue.current.catch(() => undefined)
        .then(() => saveEventWebsite(eventId, hostCode, draft))
        .then(() => undefined);
      pending = { revision: snapshot, promise };
      pendingSave.current = pending;
      saveQueue.current = promise;
    }
    try {
      await pending.promise;
      if (revision.current === snapshot) {
        setIsDirty(false);
        setSaveState('saved');
      }
    } catch (saveError) {
      setSaveState('error');
      throw saveError;
    } finally {
      if (pendingSave.current === pending) pendingSave.current = null;
    }
  }, [eventId]);

  useEffect(() => {
    let isCurrent = true;
    const hostCode = getHostCode();

    setIsLoading(true);
    setEvent(null);
    setDocument(null);
    setWebsiteAssets([]);
    setPreviewedGalleryAsset(null);
    setIsCoverPreviewOpen(false);
    setIsEnvelopePreviewOpen(false);
    setPreviewOpened(false);

    if (!eventId || !hostCode) {
      setError('This event is unavailable.');
      setIsLoading(false);
      return;
    }

    getEventsByHostCode(hostCode)
      .then(async events => {
        if (!isCurrent) return;
        const ownedEvent = events.find(candidate => candidate.id === eventId) ?? null;
        setEvent(ownedEvent);
        if (!ownedEvent) {
          setError('You do not have access to this event.');
          return;
        }
        const [website, assets] = await Promise.all([
          getEventWebsite(ownedEvent.id, hostCode),
          getWebsiteAssets(ownedEvent.id, hostCode),
        ]);
        if (isCurrent) {
          setDocument(ensureWebsiteSections(website?.draft_document ?? createWebsiteDraft(ownedEvent.name, ownedEvent.date, 'garden', ownedEvent.cover_photo_path, ownedEvent.start_time), ownedEvent.date, ownedEvent.start_time));
          setWebsiteAssets(assets);
          setSlug(website?.public_slug ? invitationSlugTitle(ownedEvent.id, website.public_slug) : slugifyInvitationName(ownedEvent.name));
          setHasEditedSlug(Boolean(website?.public_slug));
        }
      })
      .catch(() => {
        if (isCurrent) setError('We could not load this event. Please try again.');
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => { isCurrent = false; };
  }, [eventId]);

  useEffect(() => {
    if (!isDirty && !isUploadingMusic) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [isDirty, isUploadingMusic]);

  if (isLoading) {
    return <main className="website-builder-state"><p>Loading invitation workspace...</p></main>;
  }

  if (error || !event) {
    return (
      <main className="website-builder-state">
        <p>{error}</p>
        <button type="button" onClick={() => navigate('/host')}>Back to events</button>
      </main>
    );
  }

  const selectTemplate = (templateId: WebsiteTemplateId) => {
    const nextDocument: WebsiteDocument = document
      ? {
        ...document,
        template_id: templateId,
        theme: {
          ...document.theme,
          palette_id: templateId,
          font_pair_id: templateId === 'modern' ? 'modern' : 'editorial',
        },
      }
      : createWebsiteDraft(event.name, event.date, templateId, event.cover_photo_path, event.start_time);
    setDocument(nextDocument);
    markDirty();
  };

  const templates: Array<{ id: WebsiteTemplateId; name: string; description: string }> = [
    { id: 'garden', name: 'Photo Letter', description: 'A photo-first invitation with quiet editorial type.' },
    { id: 'modern', name: 'City Vow', description: 'Editorial type with a confident reveal.' },
    { id: 'classic', name: 'Sunday Heirloom', description: 'Timeless details and quiet motion.' },
  ];

  const hero = document?.sections.find(section => section.type === 'hero');
  const heroContent = hero?.content ?? {};
  const heroNames = typeof heroContent.couple_names === 'string' ? heroContent.couple_names : event.name;
  const heroDate = typeof heroContent.date === 'string' ? heroContent.date : '';
  const heroMessage = typeof heroContent.message === 'string' ? heroContent.message : '';
  const shareImagePath = typeof heroContent.share_image_path === 'string' ? heroContent.share_image_path : '';
  const coverPhotoPath = typeof heroContent.cover_photo_path === 'string' ? heroContent.cover_photo_path : event.cover_photo_path;
  const coverPhotoUrl = coverPhotoPath ? getPhotoUrl(coverPhotoPath) : undefined;
  const coverPosition = typeof heroContent.cover_position === 'string' ? heroContent.cover_position : 'center';
  const story = document?.sections.find(section => section.type === 'story');
  const countdown = document?.sections.find(section => section.type === 'countdown');
  const details = document?.sections.find(section => section.type === 'details');
  const timelineSection = document?.sections.find(section => section.type === 'timeline');
  const attire = document?.sections.find(section => section.type === 'attire');
  const gifts = document?.sections.find(section => section.type === 'gifts');
  const closing = document?.sections.find(section => section.type === 'closing');
  const gallery = document?.sections.find(section => section.type === 'gallery');
  const entourage = document?.sections.find(section => section.type === 'entourage');
  const rsvp = document?.sections.find(section => section.type === 'rsvp');
  const camera = document?.sections.find(section => section.type === 'camera');
  const contentText = (content: Record<string, unknown> | undefined, field: string) => typeof content?.[field] === 'string' ? content[field] as string : '';
  const storyPhotoPaths = Array.isArray(story?.content.photo_paths) ? story.content.photo_paths.filter((path): path is string => typeof path === 'string') : [];
  const galleryPhotoPaths = Array.isArray(gallery?.content.photo_paths) ? gallery.content.photo_paths.filter((path): path is string => typeof path === 'string') : [];
  const storyAssets = assetsForInvitationSection(websiteAssets, 'story', storyPhotoPaths, galleryPhotoPaths, shareImagePath);
  const galleryAssets = assetsForInvitationSection(websiteAssets, 'gallery', storyPhotoPaths, galleryPhotoPaths, shareImagePath);
  const sealAssets = websiteAssets.filter(asset => asset.asset_usage === 'seal');
  const backgroundAssets = websiteAssets.filter(asset => asset.asset_usage === 'background');
  const musicAssets = websiteAssets.filter(asset => asset.asset_usage === 'music');
  const musicPath = document?.theme.music_path || '';
  const backgroundPhotoPath = document?.theme.background_photo_path || '';
  const canUseCoverAsDefault = document?.theme.background_photo_path === undefined && Boolean(typeof heroContent.cover_photo_path === 'string' && heroContent.cover_photo_path.trim());
  const seal = document ? invitationSeal(document, event.name) : { text: '', imagePath: '' };
  const sealMode = heroContent.seal_mode === 'image' ? 'image' : 'text';
  const galleryLayout = invitationGalleryLayout(gallery?.content.layout);
  const galleryLimit = invitationGalleryPhotoLimit(galleryLayout);
  const currentEntourageGroups = entourageGroups(entourage?.content);
  const sponsorGroup = currentEntourageGroups.find(group => group.id === 'sponsors') ?? { id: 'sponsors', title: 'Sponsors', members: [] };
  const partyGroups = currentEntourageGroups.filter(group => group.id !== 'sponsors');
  const timeline = invitationTimeline(timelineSection?.content);
  const attireColors = invitationColors(attire?.content);

  const updateHero = (field: 'couple_names' | 'date' | 'message' | 'cover_photo_path' | 'cover_position' | 'entrance_heading' | 'entrance_effect' | 'seal_mode' | 'seal_text' | 'seal_font' | 'seal_image_path', value: string) => {
    if (!document) return;
    setDocument(current => current ? {
      ...current,
      sections: current.sections.map(section => section.type === 'hero'
        ? { ...section, content: { ...section.content, [field]: value } }
        : section),
    } : current);
    markDirty();
    if (field === 'couple_names' && !hasEditedSlug) setSlug(slugifyInvitationName(value));
  };

  const updateSection = (sectionId: string | undefined, field: string, value: string | number) => {
    if (!document || !sectionId) {
      notifyError('This section is unavailable. Reload the editor and try again.');
      return;
    }
    setDocument({
      ...document,
      sections: document.sections.map(section => section.id === sectionId
        ? { ...section, content: { ...section.content, [field]: value } }
        : section),
    });
    markDirty();
  };

  const updateTheme = <K extends 'palette_id' | 'font_pair_id' | 'section_font_id' | 'detail_font_id' | 'texture_id' | 'background_photo_path' | 'music_path'>(field: K, value: NonNullable<WebsiteDocument['theme'][K]>) => {
    if (!document) return;
    setDocument({ ...document, theme: { ...document.theme, [field]: value } });
    markDirty();
  };

  const updateTypography = (id: string, typography: SectionTypography) => {
    if (!document) return;
    setDocument({ ...document, sections: document.sections.map(section => section.id === id
      ? { ...section, content: { ...section.content, typography } }
      : section) });
    markDirty();
  };

  const updateFontSize = (field: 'heading_size' | 'detail_size', value: number) => {
    if (!document) return;
    setDocument({ ...document, theme: { ...document.theme, [field]: value } });
    markDirty();
  };

  const toggleStoryPhoto = (storagePath: string) => {
    if (!storyPhotoPaths.includes(storagePath) && storyPhotoPaths.length >= 2) {
      notifyError('Choose up to two photos for the Our Story collage.');
      return;
    }
    if (!document || !story?.id) return;
    const paths = storyPhotoPaths.includes(storagePath)
      ? storyPhotoPaths.filter(path => path !== storagePath)
      : [...storyPhotoPaths, storagePath];
    setDocument({ ...document, sections: document.sections.map(section => section.id === story.id ? { ...section, content: { ...section.content, photo_paths: paths } } : section) });
    markDirty();
    if (storyPhotoPaths.includes(storagePath)) notifySuccess('Photo removed from Our Story. Save Draft to keep this change.');
  };

  const toggleGalleryPhoto = (storagePath: string) => {
    if (!galleryPhotoPaths.includes(storagePath) && galleryPhotoPaths.length >= galleryLimit) {
      notifyError(`Choose up to ${galleryLimit} photos for this gallery layout.`);
      return;
    }
    const paths = galleryPhotoPaths.includes(storagePath)
      ? galleryPhotoPaths.filter(path => path !== storagePath)
      : [...galleryPhotoPaths, storagePath];
    if (!document || !gallery?.id) return;
    setDocument({ ...document, sections: document.sections.map(section => section.id === gallery.id ? { ...section, content: { ...section.content, photo_paths: paths } } : section) });
    markDirty();
    if (galleryPhotoPaths.includes(storagePath)) notifySuccess('Photo removed from the gallery. Save Draft to keep this change.');
  };

  const updateEntourageGroups = (groups: EntourageGroup[]) => {
    if (!document || !entourage?.id) return;
    setDocument({ ...document, sections: document.sections.map(section => section.id === entourage.id ? { ...section, content: { ...section.content, groups } } : section) });
    markDirty();
  };

  const updateSponsorGroup = (group: EntourageGroup) => {
    updateEntourageGroups(currentEntourageGroups.some(current => current.id === 'sponsors')
      ? currentEntourageGroups.map(current => current.id === 'sponsors' ? group : current)
      : [group, ...currentEntourageGroups]);
  };

  const updateTimeline = (entries: TimelineEntry[]) => {
    if (!document || !timelineSection?.id) return;
    setDocument({ ...document, sections: document.sections.map(section => section.id === timelineSection.id
      ? { ...section, content: { ...section.content, timeline: entries } }
      : section) });
    markDirty();
  };

  const updateAttireColors = (field: 'colors' | 'male_colors' | 'female_colors', colors: InvitationColor[]) => {
    if (!document || !attire?.id) return;
    setDocument({ ...document, sections: document.sections.map(section => section.id === attire.id
      ? { ...section, content: { ...section.content, [field]: colors } }
      : section) });
    markDirty();
  };

  const uploadInvitationImage = async (file: File | null, destination: Exclude<WebsiteAssetUsage, 'share' | 'music'>) => {
    const hostCode = getHostCode();
    if (!file) return;
    if (!hostCode) {
      notifyError('Host access is required to upload invitation photos.');
      return;
    }
    if (destination === 'story' && storyPhotoPaths.length >= 2) {
      notifyError('Remove a story photo before uploading another.');
      return;
    }
    if (destination === 'gallery' && galleryPhotoPaths.length >= galleryLimit) {
      notifyError(`Remove a gallery photo before uploading another (limit ${galleryLimit}).`);
      return;
    }
    setUploadingAssetUsage(destination);
    try {
      const optimized = await optimizeInvitationImage(file);
      const asset = await uploadWebsiteAsset(event.id, hostCode, optimized, destination);
      setWebsiteAssets(current => [asset, ...current]);
      setDocument(current => current ? destination === 'background'
        ? { ...current, theme: { ...current.theme, background_photo_path: asset.storage_path } }
        : { ...current, sections: current.sections.map(section => {
        if (destination === 'seal' && section.type === 'hero') return { ...section, content: { ...section.content, seal_mode: 'image', seal_image_path: asset.storage_path } };
        if (section.type === destination) {
          const paths = Array.isArray(section.content.photo_paths) ? section.content.photo_paths.filter((path): path is string => typeof path === 'string') : [];
          return { ...section, content: { ...section.content, photo_paths: [...paths, asset.storage_path] } };
        }
        return section;
      }) } : current);
      markDirty();
      const location = destination === 'story' ? 'Story photo' : destination === 'seal' ? 'Seal image' : destination === 'background' ? 'Background photo' : 'Gallery photo';
      notifySuccess(`${location} uploaded. Save Draft to keep your selection.`);
    } catch (error) {
      console.error('Could not prepare or upload the invitation image:', error);
      notifyError(error instanceof ImageOptimizationError ? error.message : 'Could not prepare or upload the invitation image. Please try again.');
    } finally {
      setUploadingAssetUsage(null);
    }
  };

  const uploadMusic = async (file: File | null) => {
    if (!file) return;
    if (isUploadingMusic || isPublishing) return;
    const hostCode = getHostCode();
    if (!hostCode) {
      notifyError('Host access is required to upload music.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      notifyError('Music must be 15 MB or smaller.');
      return;
    }
    setIsUploadingMusic(true);
    try {
      const asset = await uploadWebsiteMusic(event.id, hostCode, file);
      setWebsiteAssets(current => [asset, ...current]);
      setDocument(current => current ? { ...current, theme: { ...current.theme, music_path: asset.storage_path } } : current);
      markDirty();
      notifySuccess('Music uploaded. Save Draft or publish to keep your selection.');
    } catch (error) {
      console.error('Could not upload invitation music:', error);
      notifyError(error instanceof Error ? error.message : 'Could not upload invitation music.');
    } finally {
      setIsUploadingMusic(false);
    }
  };

  const deleteInvitationImage = async (asset: WebsiteAsset) => {
    const hostCode = getHostCode();
    if (!hostCode || !document) {
      notifyError('Host access is required to delete invitation assets.');
      return;
    }
    if (deletingAssetId) return;
    setDeletingAssetId(asset.id);
    try {
      await deleteWebsiteAsset(event.id, hostCode, asset.id);
      setWebsiteAssets(current => current.filter(current => current.id !== asset.id));
      setDocument(current => current ? removeInvitationAssetReferences(current, asset.storage_path) : current);
      markDirty();
      setPreviewedGalleryAsset(null);
      setAssetToDelete(null);
      notifySuccess(`${asset.asset_usage === 'music' ? 'Music' : 'Photo'} deleted. Save Draft to keep changes to the invitation.`);
    } catch (error) {
      console.error('Could not delete invitation asset:', error);
      notifyError(`Could not delete the invitation ${asset.asset_usage === 'music' ? 'music' : 'image'}. Please try again.`);
    } finally {
      setDeletingAssetId(null);
    }
  };

  const toggleSection = (sectionId: string) => {
    if (!document) return;
    setDocument({
      ...document,
      sections: document.sections.map(section => section.id === sectionId ? { ...section, visible: !section.visible } : section),
    });
    markDirty();
  };

  const toggleSectionWave = (sectionId: string) => {
    if (!document) return;
    setDocument({
      ...document,
      sections: document.sections.map(section => section.id === sectionId
        ? { ...section, content: { ...section.content, wave_divider: !invitationWaveDivider(section) } }
        : section),
    });
    markDirty();
  };

  const toggleSectionTransparency = (sectionId: string) => {
    setDocument(current => current ? {
      ...current,
      sections: current.sections.map(section => section.id === sectionId
        ? { ...section, content: { ...section.content, transparent_background: section.content.transparent_background !== true } }
        : section),
    } : current);
    markDirty();
  };

  const showBackgroundOptions = () => {
    const group = backgroundGroupRef.current;
    if (!group) return;
    group.open = true;
    group.scrollIntoView({ block: 'nearest' });
    group.querySelector('summary')?.focus();
  };

  const moveSection = (sectionId: string, direction: -1 | 1) => {
    if (!document) return;
    const index = document.sections.findIndex(section => section.id === sectionId);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= document.sections.length ||
      document.sections[index].type === 'hero' || document.sections[destination].type === 'hero') return;
    const sections = [...document.sections];
    [sections[index], sections[destination]] = [sections[destination], sections[index]];
    setDocument({ ...document, sections });
    markDirty();
  };

  const uploadCover = async (file: File | null) => {
    const hostCode = getHostCode();
    if (!file) return;
    if (!hostCode) {
      notifyError('Host access is required to upload a cover photo.');
      return;
    }

    setIsUploadingCover(true);
    try {
      const optimized = await optimizeInvitationImage(file);
      const updatedEvent = await uploadEventCover(event.id, hostCode, optimized);
      setEvent(updatedEvent);
      updateHero('cover_photo_path', updatedEvent.cover_photo_path ?? '');
      notifySuccess('Cover photo uploaded. Save Draft to keep it on the invitation.');
    } catch (error) {
      console.error('Could not prepare or upload the cover photo:', error);
      notifyError(error instanceof ImageOptimizationError ? error.message : 'Could not prepare or upload the cover photo. Please try again.');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const removeCover = async () => {
    const hostCode = getHostCode();
    if (!hostCode || !document) {
      notifyError('Host access is required to remove the cover photo.');
      return;
    }
    if (isUploadingCover || isRemovingCover) return;
    setIsRemovingCover(true);
    try {
      const updatedEvent = await deleteEventCover(event.id, hostCode);
      setEvent(updatedEvent);
      updateHero('cover_photo_path', '');
      setIsCoverPreviewOpen(false);
      notifySuccess('Cover photo removed. Save Draft to keep this change.');
    } catch {
      notifyError('Could not remove the cover photo. Please try again.');
    } finally {
      setIsRemovingCover(false);
    }
  };

  const publishWebsite = async () => {
    if (isUploadingMusic) {
      notifyError('Wait for the music upload to finish before publishing.');
      return;
    }
    const hostCode = getHostCode();
    if (!hostCode || !document) {
      notifyError('Host access is required to publish this invitation.');
      return;
    }
    setIsPublishing(true);
    let draftSaved = false;
    try {
      await saveDraft(document, revision.current);
      draftSaved = true;
      const published = await publishEventWebsite(event.id, hostCode, invitationSlug(event.id, slug));
      setSlug(published.public_slug ? invitationSlugTitle(event.id, published.public_slug) : slug);
      notifySuccess('Invitation website published.');
    } catch (publishFailure) {
      notifyError(draftSaved
        ? publishFailure instanceof Error ? publishFailure.message : 'Could not publish invitation website'
        : 'Could not save invitation draft. Your edits are still here.');
    } finally {
      setIsPublishing(false);
    }
  };

  const saveCurrentDraft = () => {
    if (!document || !isDirty) return;
    const snapshot = revision.current;
    void saveDraft(document, snapshot)
      .then(() => { if (revision.current === snapshot) notifySuccess('Invitation draft saved.'); })
      .catch(() => notifyError('Could not save invitation draft. Your edits are still here.'));
  };

  const copyInvitationUrl = async () => {
    const normalizedSlug = slugifyInvitationName(slug);
    if (!normalizedSlug) {
      notifyError('Add names or a valid invitation URL before copying.');
      return;
    }
    try {
      await copyTextToClipboard(`${window.location.origin}/${invitationSlug(event.id, normalizedSlug)}`);
      notifySuccess('Invitation URL copied.');
    } catch {
      notifyError('Could not copy the invitation URL. Please try again.');
    }
  };

  return (
    <main className="website-builder">
      <header className="website-builder-header">
        <div>
          <p className="website-builder-eyebrow">Invitation website</p>
          <h1>{event.name}</h1>
        </div>
      </header>

      <section className="website-builder-intro" aria-labelledby="website-builder-title">
        <div>
          <p className="website-builder-kicker">Step 1</p>
          <h2 id="website-builder-title">Choose a starting mood</h2>
          <p>Every detail stays editable. Start with the invitation feeling that fits your day.</p>
        </div>
        <div className={`website-builder-save-state ${saveState}`} role="status">
          {isDirty && saveState === 'idle' && <>Unsaved changes</>}
          {saveState === 'saving' && <><LoaderCircle size={15} aria-hidden="true" /> Saving draft</>}
          {saveState === 'saved' && <><Check size={15} aria-hidden="true" /> Draft saved</>}
          {saveState === 'error' && <>Could not save invitation draft. Your edits are still here. <button type="button" onClick={saveCurrentDraft}>Retry save</button></>}
        </div>
      </section>

      <section className="template-gallery" aria-label="Invitation templates">
        {templates.map((template, index) => {
          const isSelected = document?.template_id === template.id;
          return (
            <button
              key={template.id}
              type="button"
              className={`template-option template-${template.id} ${isSelected ? 'selected' : ''}`}
              onClick={() => selectTemplate(template.id)}
              aria-pressed={isSelected}
            >
              <span className="template-art" aria-hidden="true">
                <img src={templateSampleImage} alt="" />
                <span className="template-art-kicker">An invitation to celebrate</span>
                <span className="template-art-names">Avery<br />&amp; Jordan</span>
                <span className="template-art-date">SEPTEMBER 21</span>
                <span className="template-art-mark">A <span>&amp;</span> J</span>
              </span>
              <span className="template-copy">
                <span className="template-copy-index">0{index + 1} / 0{templates.length}</span>
                <strong>{template.name}</strong>
                <small>{template.description}</small>
                <span className="template-copy-action">Explore this look <ArrowUpRight size={18} aria-hidden="true" /></span>
              </span>
              {isSelected && <span className="template-selected"><Check size={15} aria-hidden="true" /> Selected</span>}
            </button>
          );
        })}
      </section>

      <section className="website-editor-workspace">
        <form className={`website-editor-panel ${isEditorCollapsed ? 'collapsed' : ''}`} onSubmit={(submission) => { submission.preventDefault(); publishWebsite(); }} onInvalid={event => { if (event.target instanceof HTMLElement) event.target.closest('details')?.setAttribute('open', ''); }}>
          <div className="website-editor-panel-heading">
            <div>
              <p className="website-builder-kicker">Step 2</p>
              <h2 id="website-editor-heading" ref={editorHeadingRef} tabIndex={-1}>Make it yours</h2>
            </div>
            <LayoutTemplate size={21} aria-hidden="true" />
            <button type="button" className="editor-collapse-button" onClick={() => setIsEditorCollapsed(collapsed => !collapsed)} aria-expanded={!isEditorCollapsed} aria-label={isEditorCollapsed ? 'Expand editor controls' : 'Minimize editor controls'}>{isEditorCollapsed ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronUp size={20} aria-hidden="true" />}</button>
          </div>
          <div className="website-editor-scroll">
          <EditorGroup title="Cover" defaultOpen>
          <div className="website-section-fields">
          <label htmlFor="invitation-names">Names
            <input id="invitation-names" value={heroNames} onChange={(input) => updateHero('couple_names', input.target.value)} maxLength={120} />
          </label>
          <label htmlFor="invitation-date">Date
            <input id="invitation-date" value={heroDate} onChange={(input) => updateHero('date', input.target.value)} maxLength={80} />
          </label>
          <label htmlFor="invitation-message">Invitation message
            <textarea id="invitation-message" value={heroMessage} onChange={(input) => updateHero('message', input.target.value)} maxLength={280} rows={4} />
          </label>
          <p className="website-share-hint">Shared links use your published names, invitation message, and cover photo.</p>
          <label className="website-cover-picker" htmlFor="invitation-cover">Cover photo
            <PhotoUploadLabel uploading={isUploadingCover} label="Choose photo" />
            <input id="invitation-cover" type="file" accept="image/jpeg,image/png,image/webp" disabled={isUploadingCover || isRemovingCover} onChange={(input) => { void uploadCover(input.target.files?.[0] ?? null); input.target.value = ''; }} />
          </label>
          {coverPhotoUrl && <div className="website-cover-actions"><button type="button" onClick={() => setIsCoverPreviewOpen(true)}><Eye size={16} aria-hidden="true" /> Preview cover</button><button type="button" disabled={isUploadingCover || isRemovingCover} onClick={removeCover}>{isRemovingCover ? <span className="website-photo-progress" role="status"><LoaderCircle size={16} aria-hidden="true" /> Removing cover...</span> : <><Trash2 size={16} aria-hidden="true" /> Remove cover</>}</button></div>}
          {coverPhotoUrl && <label htmlFor="invitation-cover-position">Photo position
            <select id="invitation-cover-position" value={coverPosition} onChange={(input) => updateHero('cover_position', input.target.value)}>
              <option value="left center">Left</option>
              <option value="center">Center</option>
              <option value="right center">Right</option>
            </select>
          </label>}
          <SectionTypographyControls section={hero} theme={document?.theme} label="Cover" onChange={updateTypography} />
          </div>
          </EditorGroup>
          <EditorGroup title="Music">
            <div className="website-section-fields">
              <p>Optional background music starts when guests open the envelope. Upload an MP3 or M4A up to 15 MB.</p>
              <p role="status">{musicPath ? `Selected: ${musicAssets.find(asset => asset.storage_path === musicPath)?.original_filename || 'Music'}` : 'No music selected.'}</p>
              <label className="website-gallery-upload" htmlFor="invitation-music-upload">
                <span role={isUploadingMusic ? 'status' : undefined}>{isUploadingMusic ? 'Uploading music...' : 'Upload music'}</span>
                <input id="invitation-music-upload" type="file" accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a" disabled={isUploadingMusic || isPublishing} onChange={input => { void uploadMusic(input.target.files?.[0] ?? null); input.target.value = ''; }} />
              </label>
              {musicPath && <><audio controls preload="none" src={getPhotoUrl(musicPath)}>Your browser cannot preview this audio.</audio><button type="button" className="add-entourage-group" onClick={() => updateTheme('music_path', '')}>Remove music from invitation</button></>}
              {musicAssets.map(asset => <div className="website-music-asset" key={asset.id}>
                <button type="button" disabled={deletingAssetId === asset.id} onClick={() => updateTheme('music_path', asset.storage_path)} aria-pressed={musicPath === asset.storage_path}>{musicPath === asset.storage_path ? 'Selected' : 'Use'}: {asset.original_filename}</button>
                <button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(asset)} aria-label={`Delete ${asset.original_filename}`}><Trash2 size={16} aria-hidden="true" /></button>
              </div>)}
              <p>Publish the invitation to update what guests hear.</p>
            </div>
          </EditorGroup>
          <EditorGroup title="Background photo" detailsRef={backgroundGroupRef}>
          <div className="website-section-fields">
            <p>Choose a photo that stays in place as guests scroll. Turn on Transparent for each section in Section order and settings to reveal it. Check that your text remains readable.</p>
            <p role="status">{backgroundPhotoPath ? `Current background: ${backgroundAssets.find(asset => asset.storage_path === backgroundPhotoPath)?.original_filename || (backgroundPhotoPath === coverPhotoPath ? 'Cover photo' : 'Background photo')}` : canUseCoverAsDefault ? 'Current background: Cover photo (default).' : 'No background photo selected.'}</p>
            <label className="website-gallery-upload" htmlFor="invitation-background-upload"><PhotoUploadLabel uploading={uploadingAssetUsage === 'background'} label="Upload background photo" /><input id="invitation-background-upload" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAssetUsage !== null} onChange={input => { void uploadInvitationImage(input.target.files?.[0] ?? null, 'background'); input.target.value = ''; }} /></label>
            {backgroundAssets.length > 0 && <p>Select an uploaded photo below to use it instead. Publish your invitation to update the public link.</p>}
            {backgroundAssets.length > 0 && <div className="website-gallery-picker" aria-label="Select a background photo">
              {backgroundAssets.map(asset => <div className={`website-gallery-asset ${backgroundPhotoPath === asset.storage_path ? 'selected' : ''}`} key={asset.id}>
                <button type="button" className="gallery-asset-select" disabled={deletingAssetId === asset.id} onClick={() => updateTheme('background_photo_path', asset.storage_path)} aria-pressed={backgroundPhotoPath === asset.storage_path} aria-label={`Use ${asset.original_filename} as the background`}><img src={getPhotoUrl(asset.storage_path)} alt="" /><span>{backgroundPhotoPath === asset.storage_path ? 'Selected' : 'Use photo'}: {asset.original_filename}</span></button>
                <div className="gallery-asset-actions"><button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(asset)} aria-label={`Delete ${asset.original_filename}`} title="Delete background photo"><Trash2 size={15} aria-hidden="true" /></button></div>
                {deletingAssetId === asset.id && <span className="website-asset-progress" role="status">Deleting...</span>}
              </div>)}
            </div>}
            {coverPhotoPath && backgroundPhotoPath !== coverPhotoPath && <button type="button" className="add-entourage-group" onClick={() => updateTheme('background_photo_path', coverPhotoPath)}>Use cover photo instead</button>}
            {(backgroundPhotoPath || canUseCoverAsDefault) && <button type="button" className="add-entourage-group" onClick={() => updateTheme('background_photo_path', '')}>Remove current background</button>}
          </div>
          </EditorGroup>
          <EditorGroup title="Envelope &amp; seal">
          <div className="website-section-fields">
            <p>Guests open a themed envelope before viewing your invitation.</p>
            <div className={`invitation-entrance-theme-${document?.template_id || 'garden'} website-seal-preview`} aria-label="Seal preview">
              <InvitationSeal text={seal.text} imagePath={seal.imagePath} font={document ? invitationSealFont(document) : 'editorial'} />
            </div>
            <button type="button" className="add-entourage-group" onClick={() => setIsEnvelopePreviewOpen(true)}><Eye size={16} aria-hidden="true" /> Preview opening</button>
            <label htmlFor="invitation-entrance-effect">Opening celebration
              <select id="invitation-entrance-effect" value={document ? invitationEntranceEffect(document) : 'confetti'} onChange={input => updateHero('entrance_effect', input.target.value)}>
                <option value="confetti">Confetti</option>
                <option value="flowers">Flowers</option>
                <option value="both">Confetti and flowers</option>
                <option value="none">None</option>
              </select>
            </label>
            <label htmlFor="invitation-entrance-heading">Envelope heading
              <input id="invitation-entrance-heading" value={typeof heroContent.entrance_heading === 'string' ? heroContent.entrance_heading : ''} onChange={input => updateHero('entrance_heading', input.target.value)} maxLength={60} placeholder={DEFAULT_ENTRANCE_HEADING} />
            </label>
            <label htmlFor="invitation-seal-mode">Seal design
              <select id="invitation-seal-mode" value={sealMode} onChange={input => updateHero('seal_mode', input.target.value)}>
                <option value="text">Letters or monogram</option>
                <option value="image">Uploaded image</option>
              </select>
            </label>
            <label htmlFor="invitation-seal-text">Seal letters
              <input id="invitation-seal-text" value={typeof heroContent.seal_text === 'string' ? heroContent.seal_text : ''} onChange={input => updateHero('seal_text', input.target.value)} maxLength={12} placeholder={seal.text} />
            </label>
            <label htmlFor="invitation-seal-font">Monogram font
              <select id="invitation-seal-font" value={document ? invitationSealFont(document) : 'editorial'} onChange={input => updateHero('seal_font', input.target.value)}>
                {INVITATION_FONT_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </label>
            {sealMode === 'image' && <>
              <p>Choose an image for the seal, or use your letters until one is selected.</p>
              <label className="website-gallery-upload" htmlFor="invitation-seal-upload"><PhotoUploadLabel uploading={uploadingAssetUsage === 'seal'} label="Upload seal image" /><input id="invitation-seal-upload" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAssetUsage !== null} onChange={input => { void uploadInvitationImage(input.target.files?.[0] ?? null, 'seal'); input.target.value = ''; }} /></label>
              {sealAssets.length > 0 && <div className="website-gallery-picker" aria-label="Select a seal image">
                {sealAssets.map(asset => <div className={`website-gallery-asset ${seal.imagePath === asset.storage_path ? 'selected' : ''}`} key={asset.id}>
                  <button type="button" className="gallery-asset-select" disabled={deletingAssetId === asset.id} onClick={() => updateHero('seal_image_path', asset.storage_path)} aria-pressed={seal.imagePath === asset.storage_path} aria-label={`Use ${asset.original_filename} for the seal`}><img src={getPhotoUrl(asset.storage_path)} alt="" /><span>{asset.original_filename}</span></button>
                  <div className="gallery-asset-actions"><button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(asset)} aria-label={`Delete ${asset.original_filename}`} title="Delete seal image"><Trash2 size={15} aria-hidden="true" /></button></div>
                  {deletingAssetId === asset.id && <span className="website-asset-progress" role="status">Deleting...</span>}
                </div>)}
              </div>}
              {seal.imagePath && <button type="button" className="add-entourage-group" onClick={() => updateHero('seal_image_path', '')}>Remove seal image</button>}
            </>}
          </div>
          </EditorGroup>
          <EditorGroup title="Countdown">
          <div className="website-section-fields">
            <SectionTypographyControls section={countdown} theme={document?.theme} label="Countdown" onChange={updateTypography} />
            <p>Counts down to the event start, or the event date if no start time was set. Set the exact date and time for guests here.</p>
            <label htmlFor="invitation-countdown-title">Section title
              <input id="invitation-countdown-title" value={contentText(countdown?.content, 'title')} onChange={input => updateSection(countdown?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-countdown-target">Date and time
              <input id="invitation-countdown-target" type="datetime-local" value={countdownInputValue(contentText(countdown?.content, 'target_at'))} onChange={input => updateSection(countdown?.id, 'target_at', countdownTarget(input.target.value))} />
            </label>
          </div>
          </EditorGroup>
          <EditorGroup title="Our Story">
          <div className="website-section-fields">
            <SectionTypographyControls section={story} theme={document?.theme} label="Our Story" onChange={updateTypography} />
            <label htmlFor="invitation-story-title">Section title
              <input id="invitation-story-title" value={contentText(story?.content, 'title')} onChange={(input) => updateSection(story?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-story">Story
              <textarea id="invitation-story" value={contentText(story?.content, 'body')} onChange={(input) => updateSection(story?.id, 'body', input.target.value)} maxLength={800} rows={4} />
            </label>
            <p>Add up to two photos for a layered collage below your story. Select your story photos in the order you want them shown.</p>
            <label className="website-gallery-upload" htmlFor="invitation-story-upload"><PhotoUploadLabel uploading={uploadingAssetUsage === 'story'} label="Add story photo" /><input id="invitation-story-upload" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAssetUsage !== null} onChange={(input) => { void uploadInvitationImage(input.target.files?.[0] ?? null, 'story'); input.target.value = ''; }} /></label>
            <p className="gallery-selection-count" role="status">{storyPhotoPaths.length} of 2 story photos selected</p>
            <div className="website-gallery-picker" aria-label="Select photos for the Our Story collage">
              {storyAssets.length === 0 ? <p>Upload photos to add them to your story.</p> : storyAssets.map(asset => <div className={`website-gallery-asset ${storyPhotoPaths.includes(asset.storage_path) ? 'selected' : ''}`} key={asset.id}>
                <button type="button" className="gallery-asset-select" disabled={uploadingAssetUsage !== null || deletingAssetId === asset.id} onClick={() => toggleStoryPhoto(asset.storage_path)} aria-pressed={storyPhotoPaths.includes(asset.storage_path)} aria-label={`${storyPhotoPaths.includes(asset.storage_path) ? 'Remove' : 'Add'} ${asset.original_filename} ${storyPhotoPaths.includes(asset.storage_path) ? 'from' : 'to'} Our Story`}><img src={getPhotoUrl(asset.storage_path)} alt="" /><span>{storyPhotoPaths.includes(asset.storage_path) ? `Photo ${storyPhotoPaths.indexOf(asset.storage_path) + 1} - ` : ''}{asset.original_filename}</span></button>
                <div className="gallery-asset-actions"><button type="button" onClick={() => setPreviewedGalleryAsset(asset)} aria-label={`Preview ${asset.original_filename}`} title="Preview image"><Eye size={15} aria-hidden="true" /></button><button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(asset)} aria-label={`Delete ${asset.original_filename}`} title="Delete image"><Trash2 size={15} aria-hidden="true" /></button></div>
                {deletingAssetId === asset.id && <span className="website-asset-progress" role="status">Deleting...</span>}
              </div>)}
            </div>
          </div>
          </EditorGroup>
          <EditorGroup title="Photo gallery">
          <div className="website-section-fields">
            <SectionTypographyControls section={gallery} theme={document?.theme} label="Photo gallery" onChange={updateTypography} />
            <label htmlFor="invitation-gallery-title">Section title
              <input id="invitation-gallery-title" value={contentText(gallery?.content, 'title')} onChange={(input) => updateSection(gallery?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-gallery-layout">Layout
              <select id="invitation-gallery-layout" value={galleryLayout} onChange={(input) => updateSection(gallery?.id, 'layout', input.target.value)}>
                <option value="collage">Interactive collage</option>
                <option value="heart">Heart collage</option>
                <option value="grid">Standard</option>
                <option value="carousel">Automatic carousel</option>
                {galleryLayout === 'strip' && <option value="strip">Photo strip (legacy)</option>}
              </select>
            </label>
            <label className="website-gallery-upload" htmlFor="invitation-gallery-upload"><PhotoUploadLabel uploading={uploadingAssetUsage === 'gallery'} label="Add gallery photos" /><input id="invitation-gallery-upload" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAssetUsage !== null} onChange={(input) => { void uploadInvitationImage(input.target.files?.[0] ?? null, 'gallery'); input.target.value = ''; }} /></label>
            {galleryLayout === 'heart' && <p className="gallery-selection-count">For the full heart, choose {HEART_GALLERY_PHOTO_LIMIT} different photos. Fewer photos will repeat to fill the shape.</p>}
            <p className="gallery-selection-count" role="status">{galleryPhotoPaths.length > galleryLimit
              ? `${galleryPhotoPaths.length} photos selected; only the first ${galleryLimit} appear in this layout. Your other photos are kept for the heart layout.`
              : `${galleryPhotoPaths.length} of ${galleryLimit} photos selected`}</p>
            <div className="website-gallery-picker" aria-label="Select invitation photos for the gallery">
              {galleryAssets.length === 0 ? <p>Upload engagement or pre-wedding photos for the gallery.</p> : galleryAssets.map(asset => <div className={`website-gallery-asset ${galleryPhotoPaths.includes(asset.storage_path) ? 'selected' : ''}`} key={asset.id}><button type="button" className="gallery-asset-select" disabled={uploadingAssetUsage !== null || deletingAssetId === asset.id} onClick={() => toggleGalleryPhoto(asset.storage_path)} aria-pressed={galleryPhotoPaths.includes(asset.storage_path)} title={galleryPhotoPaths.includes(asset.storage_path) ? 'Remove from invitation gallery' : 'Add to invitation gallery'}><img src={getPhotoUrl(asset.storage_path)} alt={asset.original_filename} onError={(image) => { image.currentTarget.style.display = 'none'; image.currentTarget.parentElement?.parentElement?.classList.add('unavailable'); }} /><span>{asset.original_filename}</span></button><div className="gallery-asset-actions"><button type="button" onClick={() => setPreviewedGalleryAsset(asset)} aria-label={`Preview ${asset.original_filename}`} title="Preview image"><Eye size={15} aria-hidden="true" /></button><button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(asset)} aria-label={`Delete ${asset.original_filename}`} title="Delete image">{deletingAssetId === asset.id ? <LoaderCircle className="website-photo-spinner" size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}</button></div>{deletingAssetId === asset.id && <span className="website-asset-progress" role="status">Deleting...</span>}</div>)}
            </div>
          </div>
          </EditorGroup>
          <EditorGroup title="Entourage &amp; sponsors">
          <div className="website-section-fields">
            <SectionTypographyControls section={entourage} theme={document?.theme} label="Entourage" onChange={updateTypography} />
            <label htmlFor="invitation-entourage-title">Section title<input id="invitation-entourage-title" value={contentText(entourage?.content, 'title')} onChange={(input) => updateSection(entourage?.id, 'title', input.target.value)} maxLength={80} /></label>
            <div className="entourage-groups">
              {partyGroups.map(group => <div className="entourage-group" key={group.id}>
                <label htmlFor={`entourage-title-${group.id}`}>Category<input id={`entourage-title-${group.id}`} value={group.title} onChange={(input) => updateEntourageGroups(currentEntourageGroups.map(current => current.id === group.id ? { ...current, title: input.target.value } : current))} maxLength={80} /></label>
                <label htmlFor={`entourage-members-${group.id}`}>Names, one per line<textarea id={`entourage-members-${group.id}`} value={group.members.join('\n')} onChange={(input) => updateEntourageGroups(currentEntourageGroups.map(current => current.id === group.id ? { ...current, members: input.target.value.split('\n') } : current))} maxLength={800} rows={3} /></label>
                <button type="button" onClick={() => updateEntourageGroups(currentEntourageGroups.filter(current => current.id !== group.id))} aria-label={`Remove ${group.title}`} title="Remove group"><Trash2 size={16} aria-hidden="true" /> Remove</button>
              </div>)}
              <button type="button" className="add-entourage-group" onClick={() => updateEntourageGroups([...currentEntourageGroups, { id: crypto.randomUUID(), title: 'New Group', members: [] }])}><Plus size={16} aria-hidden="true" /> Add group</button>
            </div>
            <div className="entourage-sponsors-fields">
              <span className="website-detail-heading">Sponsors</span>
              <label htmlFor="invitation-sponsors-title">Heading
                <input id="invitation-sponsors-title" value={sponsorGroup.title} onChange={input => updateSponsorGroup({ ...sponsorGroup, title: input.target.value })} maxLength={80} />
              </label>
              <label htmlFor="invitation-sponsors-members">Names, one per line
                <textarea id="invitation-sponsors-members" value={sponsorGroup.members.join('\n')} onChange={input => updateSponsorGroup({ ...sponsorGroup, members: input.target.value.split('\n') })} maxLength={800} rows={4} />
              </label>
            </div>
          </div>
          </EditorGroup>
          <EditorGroup title="RSVP">
          <div className="website-section-fields">
            <SectionTypographyControls section={rsvp} theme={document?.theme} label="RSVP" onChange={updateTypography} />
            <label htmlFor="invitation-rsvp-title">Section title<input id="invitation-rsvp-title" value={contentText(rsvp?.content, 'title')} onChange={(input) => updateSection(rsvp?.id, 'title', input.target.value)} maxLength={80} /></label>
            <label htmlFor="invitation-rsvp-button">Button label<input id="invitation-rsvp-button" value={contentText(rsvp?.content, 'button_label')} onChange={(input) => updateSection(rsvp?.id, 'button_label', input.target.value)} maxLength={40} /></label>
          </div>
          </EditorGroup>
          {event?.package_type !== 'website' && <EditorGroup title="Digital camera">
          <div className="website-section-fields">
            <label className="website-typography-toggle"><input type="checkbox" checked={camera?.visible ?? false} onChange={() => { if (camera) toggleSection(camera.id); }} /> Show camera section</label>
            <p>Guests can scan the QR code or open this event's camera link.</p>
            <SectionTypographyControls section={camera} theme={document?.theme} label="Camera" onChange={updateTypography} />
            <label htmlFor="invitation-camera-title">Section title<input id="invitation-camera-title" value={contentText(camera?.content, 'title')} onChange={input => updateSection(camera?.id, 'title', input.target.value)} maxLength={80} /></label>
            <label htmlFor="invitation-camera-message">Message<textarea id="invitation-camera-message" value={contentText(camera?.content, 'message')} onChange={input => updateSection(camera?.id, 'message', input.target.value)} maxLength={280} rows={3} /></label>
          </div>
          </EditorGroup>}
          <EditorGroup title="Event details">
          <div className="website-section-fields">
            <SectionTypographyControls section={details} theme={document?.theme} label="Event details" onChange={updateTypography} />
            <label htmlFor="invitation-details-title">Section title
              <input id="invitation-details-title" value={contentText(details?.content, 'title')} onChange={input => updateSection(details?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-ceremony-place">Ceremony place
              <input id="invitation-ceremony-place" value={contentText(details?.content, 'ceremony_place')} onChange={(input) => updateSection(details?.id, 'ceremony_place', input.target.value)} maxLength={160} />
            </label>
            <label htmlFor="invitation-ceremony-time">Ceremony time
              <input id="invitation-ceremony-time" value={contentText(details?.content, 'ceremony_time')} onChange={(input) => updateSection(details?.id, 'ceremony_time', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-ceremony-directions-url">Ceremony Google Maps link
              <input id="invitation-ceremony-directions-url" type="url" inputMode="url" value={contentText(details?.content, 'ceremony_directions_url')} onChange={(input) => updateSection(details?.id, 'ceremony_directions_url', input.target.value)} placeholder="https://maps.google.com/..." maxLength={500} />
            </label>
            <label htmlFor="invitation-venue">Reception place
              <input id="invitation-venue" value={contentText(details?.content, 'venue')} onChange={(input) => updateSection(details?.id, 'venue', input.target.value)} maxLength={160} />
            </label>
            <label htmlFor="invitation-venue-time">Reception time
              <input id="invitation-venue-time" value={contentText(details?.content, 'venue_time')} onChange={(input) => updateSection(details?.id, 'venue_time', input.target.value)} maxLength={80} placeholder="e.g. Reception at 6:00 PM" />
            </label>
            <label htmlFor="invitation-venue-directions-url">Reception Google Maps link
              <input id="invitation-venue-directions-url" type="url" inputMode="url" value={contentText(details?.content, 'venue_directions_url')} onChange={(input) => updateSection(details?.id, 'venue_directions_url', input.target.value)} placeholder="https://maps.google.com/..." maxLength={500} />
            </label>
          </div>
          </EditorGroup>
          <EditorGroup title="Timeline">
          <div className="website-section-fields">
            <SectionTypographyControls section={timelineSection} theme={document?.theme} label="Timeline" onChange={updateTypography} />
            <label htmlFor="invitation-timeline-title">Section title
              <input id="invitation-timeline-title" value={contentText(timelineSection?.content, 'title')} onChange={input => updateSection(timelineSection?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <div className="website-detail-group">
              {timeline.map((entry, index) => <div className="website-timeline-entry" key={entry.id}>
                <label htmlFor={`timeline-time-${entry.id}`}>Time
                  <input id={`timeline-time-${entry.id}`} value={entry.time} onChange={input => updateTimeline(timeline.map(item => item.id === entry.id ? { ...item, time: input.target.value } : item))} maxLength={80} placeholder="e.g. 3:00 PM" />
                </label>
                <label htmlFor={`timeline-title-${entry.id}`}>Event name
                  <input id={`timeline-title-${entry.id}`} value={entry.title} onChange={input => updateTimeline(timeline.map(item => item.id === entry.id ? { ...item, title: input.target.value } : item))} maxLength={120} placeholder="e.g. Ceremony" />
                </label>
                <label htmlFor={`timeline-details-${entry.id}`}>Details (optional)
                  <textarea id={`timeline-details-${entry.id}`} value={entry.details ?? ''} onChange={input => updateTimeline(timeline.map(item => item.id === entry.id ? { ...item, details: input.target.value } : item))} maxLength={400} rows={2} placeholder="e.g. Please arrive 15 minutes early" />
                </label>
                <div className="website-timeline-actions">
                  <button type="button" disabled={index === 0} onClick={() => { const entries = [...timeline]; [entries[index - 1], entries[index]] = [entries[index], entries[index - 1]]; updateTimeline(entries); }} aria-label={`Move timeline item ${index + 1} up`}><ArrowUp size={16} aria-hidden="true" /></button>
                  <button type="button" disabled={index === timeline.length - 1} onClick={() => { const entries = [...timeline]; [entries[index + 1], entries[index]] = [entries[index], entries[index + 1]]; updateTimeline(entries); }} aria-label={`Move timeline item ${index + 1} down`}><ArrowDown size={16} aria-hidden="true" /></button>
                  <button type="button" onClick={() => updateTimeline(timeline.filter(item => item.id !== entry.id))} aria-label={`Remove timeline item ${index + 1}`}><Trash2 size={16} aria-hidden="true" /> Remove</button>
                </div>
              </div>)}
              <button type="button" className="add-entourage-group" onClick={() => updateTimeline([...timeline, { id: crypto.randomUUID(), time: '', title: '', details: '' }])}><Plus size={16} aria-hidden="true" /> Add timeline item</button>
            </div>
          </div>
          </EditorGroup>
          <EditorGroup title="Clothing motif &amp; colors">
          <div className="website-section-fields">
            <SectionTypographyControls section={attire} theme={document?.theme} label="Attire" onChange={updateTypography} />
            <label htmlFor="invitation-attire-title">Section title
              <input id="invitation-attire-title" value={contentText(attire?.content, 'title')} onChange={input => updateSection(attire?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-attire-mode">Attire guidance
              <select id="invitation-attire-mode" value={contentText(attire?.content, 'attire_mode') === 'separate' ? 'separate' : 'together'} onChange={input => updateSection(attire?.id, 'attire_mode', input.target.value)}>
                <option value="together">All guests together</option>
                <option value="separate">Separate male and female attire</option>
              </select>
            </label>
            {contentText(attire?.content, 'attire_mode') === 'separate' ? <>
              <label htmlFor="invitation-attire-male">Male attire
                <input id="invitation-attire-male" value={contentText(attire?.content, 'male_attire')} onChange={input => updateSection(attire?.id, 'male_attire', input.target.value)} maxLength={160} placeholder="e.g. Suit and tie" />
              </label>
              <AttirePaletteFields id="male-attire" label="Male attire palette" colors={invitationColors(attire?.content, 'male_colors')} onChange={colors => updateAttireColors('male_colors', colors)} />
              <label htmlFor="invitation-attire-female">Female attire
                <input id="invitation-attire-female" value={contentText(attire?.content, 'female_attire')} onChange={input => updateSection(attire?.id, 'female_attire', input.target.value)} maxLength={160} placeholder="e.g. Formal dress" />
              </label>
              <AttirePaletteFields id="female-attire" label="Female attire palette" colors={invitationColors(attire?.content, 'female_colors')} onChange={colors => updateAttireColors('female_colors', colors)} />
            </> : <label htmlFor="invitation-attire-motif">Clothing motif or dress code
              <input id="invitation-attire-motif" value={contentText(attire?.content, 'motif')} onChange={input => updateSection(attire?.id, 'motif', input.target.value)} maxLength={160} placeholder="e.g. Garden formal" />
            </label>}
            <label htmlFor="invitation-attire-colors">Shared color guidance (optional)
              <input id="invitation-attire-colors" value={contentText(attire?.content, 'color_note')} onChange={input => updateSection(attire?.id, 'color_note', input.target.value)} maxLength={160} placeholder="e.g. Sage, cream, and blush" />
            </label>
            <AttirePaletteFields id="attire" label="Shared attire palette" colors={attireColors} onChange={colors => updateAttireColors('colors', colors)} />
          </div>
          </EditorGroup>
          <EditorGroup title="Gift instructions">
          <div className="website-section-fields">
            <SectionTypographyControls section={gifts} theme={document?.theme} label="Gifts" onChange={updateTypography} />
            <label htmlFor="invitation-gifts-title">Section title
              <input id="invitation-gifts-title" value={contentText(gifts?.content, 'title')} onChange={input => updateSection(gifts?.id, 'title', input.target.value)} maxLength={80} />
            </label>
            <label htmlFor="invitation-gifts-instructions">Gift direction or instructions
              <textarea id="invitation-gifts-instructions" value={contentText(gifts?.content, 'instructions')} onChange={input => updateSection(gifts?.id, 'instructions', input.target.value)} maxLength={800} rows={4} placeholder="Share your gift preferences with guests" />
            </label>
          </div>
          </EditorGroup>
          <EditorGroup title="Closing">
          <div className="website-section-fields">
            <SectionTypographyControls section={closing} theme={document?.theme} label="Closing" onChange={updateTypography} />
            <label htmlFor="invitation-closing">Message
              <textarea id="invitation-closing" value={contentText(closing?.content, 'message')} onChange={(input) => updateSection(closing?.id, 'message', input.target.value)} maxLength={280} rows={3} />
            </label>
          </div>
          </EditorGroup>
          <EditorGroup title="Style">
          <div className="website-theme-controls">
            <p>Choose a color palette and heading styles.</p>
            <span className="website-theme-label">Palette</span>
            <div className="website-palette-options" role="radiogroup" aria-label="Invitation color palette">
              {[
                { id: 'garden', name: 'Garden' },
                { id: 'modern', name: 'Midnight' },
                { id: 'classic', name: 'Heirloom' },
              ].map(option => <button key={option.id} type="button" className={`palette-swatch palette-${option.id} ${document?.theme.palette_id === option.id ? 'selected' : ''}`} onClick={() => updateTheme('palette_id', option.id)} role="radio" aria-checked={document?.theme.palette_id === option.id}><span aria-hidden="true" /><small>{option.name}</small></button>)}
            </div>
            <span className="website-theme-label">Cover heading style</span>
            <div className="website-font-options" role="radiogroup" aria-label="Invitation heading style">
              {INVITATION_FONT_OPTIONS.map(option => <button key={option.id} type="button" className={`font-option font-${option.id} ${document?.theme.font_pair_id === option.id ? 'selected' : ''}`} onClick={() => updateTheme('font_pair_id', option.id)} role="radio" aria-checked={document?.theme.font_pair_id === option.id}>{option.name}</button>)}
            </div>
            <span className="website-theme-label">Section heading style</span>
            <div className="website-font-options" role="radiogroup" aria-label="Section heading style">
              {[
                { id: 'inherit', name: 'Match heading' },
                ...INVITATION_FONT_OPTIONS,
              ].map(option => <button key={option.id} type="button" className={`font-option font-${option.id} ${(document?.theme.section_font_id || 'inherit') === option.id ? 'selected' : ''}`} onClick={() => updateTheme('section_font_id', option.id)} role="radio" aria-checked={(document?.theme.section_font_id || 'inherit') === option.id}>{option.name}</button>)}
            </div>
            <FontSizeControl label="Global heading size" value={invitationFontSize(document?.theme.heading_size)} onChange={value => updateFontSize('heading_size', value)} />
            <span className="website-theme-label">Section detail / subsection font</span>
            <p>Changes section text and subheadings, independently of section titles.</p>
            <div className="website-font-options" role="radiogroup" aria-label="Section detail font">
              {[
                { id: 'default', name: 'Template default' },
                ...INVITATION_FONT_OPTIONS,
              ].map(option => <button key={option.id} type="button" className={`font-option font-${option.id} ${(document?.theme.detail_font_id || 'default') === option.id ? 'selected' : ''}`} onClick={() => updateTheme('detail_font_id', option.id)} role="radio" aria-checked={(document?.theme.detail_font_id || 'default') === option.id}>{option.name}</button>)}
            </div>
            <FontSizeControl label="Global detail / subsection size" value={invitationFontSize(document?.theme.detail_size)} onChange={value => updateFontSize('detail_size', value)} />
          </div>
          </EditorGroup>
          <EditorGroup title="Texture settings">
            <div className="website-theme-controls">
              <p>Choose a default, then adjust the texture and strength for each section. Transparent sections and cover photos are not textured.</p>
              <span className="website-theme-label">Default texture</span>
              <div className="website-font-options" role="radiogroup" aria-label="Default invitation texture">
                {INVITATION_TEXTURE_OPTIONS.map(option => <button key={option.id} type="button" className={`font-option ${(document?.theme.texture_id || 'paper') === option.id ? 'selected' : ''}`} onClick={() => updateTheme('texture_id', option.id)} role="radio" aria-checked={(document?.theme.texture_id || 'paper') === option.id}>{option.name}</button>)}
              </div>
              {document?.sections.map((section, index) => {
                const label = section.type === 'hero' ? 'Cover' : invitationSectionLabel(section);
                const strength = invitationTextureStrength(section.content.texture_strength);
                return <details className="website-texture-section" key={section.id}>
                  <summary>{label}{!section.visible && ' (hidden)'}</summary>
                  <div className="website-section-fields">
                    <label htmlFor={`texture-choice-${index}`}>Texture
                      <select id={`texture-choice-${index}`} aria-label={`${label} texture`} value={invitationTexture(section.content.texture_id) || 'inherit'} onChange={input => updateSection(section.id, 'texture_id', input.target.value)}>
                        <option value="inherit">Use default</option>
                        {INVITATION_TEXTURE_OPTIONS.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                      </select>
                    </label>
                    <label className="website-font-size" htmlFor={`texture-strength-${index}`}>Texture strength <span>{strength}%</span>
                      <input id={`texture-strength-${index}`} aria-label={`${label} texture strength`} type="range" min="0" max="100" step="1" value={strength} onChange={input => updateSection(section.id, 'texture_strength', Number(input.target.value))} />
                    </label>
                  </div>
                </details>;
              })}
            </div>
          </EditorGroup>
          <EditorGroup title="Section order and settings">
          <div className="website-section-manager">
            <p>Choose what guests see, arrange the flow, and control section backgrounds and waves.</p>
            {!backgroundPhotoPath && <div className="website-section-background-notice" role="status">
              <p>{canUseCoverAsDefault ? 'Transparent sections use your cover photo unless you choose another background.' : 'No background photo selected. Transparent sections will not show a photo until you choose one.'}</p>
              <button type="button" onClick={showBackgroundOptions}>Choose background photo</button>
            </div>}
            <div>
              {document?.sections.map((section, index) => (
                <div className="website-section-row" key={section.id}>
                  <div className="website-section-row-header">
                    <span>{section.type === 'hero' ? 'Cover' : section.type === 'countdown' ? 'Countdown' : section.type === 'rsvp' ? 'RSVP' : section.type === 'camera' ? 'Digital camera' : section.type === 'attire' ? 'Clothing motif & colors' : section.type === 'gifts' ? 'Gift instructions' : section.type === 'timeline' ? 'Timeline' : section.type}</span>
                    <div className="website-section-row-actions">
                      <button type="button" onClick={() => toggleSection(section.id)} disabled={event?.package_type === 'website' && section.type === 'camera'} aria-label={`${section.visible ? 'Hide' : 'Show'} ${section.type}`} title={event?.package_type === 'website' && section.type === 'camera' ? 'Camera is not included in this package' : section.visible ? 'Hide section' : 'Show section'}>
                        {section.visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
                      </button>
                      <button type="button" onClick={() => moveSection(section.id, -1)} disabled={index === 0 || section.type === 'hero' || document.sections[index - 1]?.type === 'hero'} aria-label={`Move ${section.type} up`} title="Move up"><ArrowUp size={16} aria-hidden="true" /></button>
                      <button type="button" onClick={() => moveSection(section.id, 1)} disabled={index === document.sections.length - 1 || section.type === 'hero' || document.sections[index + 1]?.type === 'hero'} aria-label={`Move ${section.type} down`} title="Move down"><ArrowDown size={16} aria-hidden="true" /></button>
                    </div>
                  </div>
                  <div className="website-section-row-settings">
                    <button type="button" className="section-setting-toggle" onClick={() => toggleSectionTransparency(section.id)} aria-pressed={section.content.transparent_background === true} aria-label={`${section.content.transparent_background === true ? 'Turn off' : 'Turn on'} transparent background for ${section.type}`} title="Show the background photo through this section">Transparent</button>
                    {section.type !== 'hero' && <button type="button" className="section-setting-toggle" onClick={() => toggleSectionWave(section.id)} aria-pressed={invitationWaveDivider(section)} aria-label={`${invitationWaveDivider(section) ? 'Turn off' : 'Turn on'} wave above ${section.type}`} title={`Wave above ${section.type}: ${invitationWaveDivider(section) ? 'on' : 'off'}`}><Waves size={16} aria-hidden="true" /> Wave</button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
          </EditorGroup>
          <div className="website-publish-fields">
            <label htmlFor="invitation-slug">Invitation URL
              <span className="website-slug-input"><span title={`${window.location.host}/${event.id}-`}>{window.location.host}/{event.id}-</span><input id="invitation-slug" value={slug} maxLength={83} onChange={(input) => { setSlug(slugifyInvitationName(input.target.value)); setHasEditedSlug(true); }} required /><button type="button" onClick={copyInvitationUrl} aria-label="Copy invitation URL" title="Copy invitation URL"><Copy size={16} aria-hidden="true" /></button></span>
            </label>
            <button type="button" className="website-save-draft-button" disabled={!isDirty || saveState === 'saving' || isPublishing || isUploadingMusic} onClick={saveCurrentDraft}><Check size={17} aria-hidden="true" /> Save Draft</button>
            <button type="submit" className="website-publish-button" disabled={isPublishing || isUploadingMusic}>
              <Globe2 size={17} aria-hidden="true" />
              {isPublishing ? 'Publishing...' : 'Publish invitation'}
            </button>
          </div>
          </div>
        </form>

        <div id="website-live-preview" ref={livePreviewRef} tabIndex={-1} className="website-live-preview" aria-label="Live invitation preview">
          <div className="website-preview-toolbar"><span className="website-preview-label"><Eye size={16} aria-hidden="true" /> Live preview</span><span><button type="button" className={previewMode === 'desktop' ? 'active' : ''} onClick={() => setPreviewMode('desktop')} aria-label="Desktop preview" title="Desktop preview" aria-pressed={previewMode === 'desktop'}><Monitor size={17} aria-hidden="true" /></button><button type="button" className={previewMode === 'tablet' ? 'active' : ''} onClick={() => setPreviewMode('tablet')} aria-label="Tablet preview" title="Tablet preview" aria-pressed={previewMode === 'tablet'}><Tablet size={17} aria-hidden="true" /></button><button type="button" className={previewMode === 'mobile' ? 'active' : ''} onClick={() => setPreviewMode('mobile')} aria-label="Mobile preview" title="Mobile preview" aria-pressed={previewMode === 'mobile'}><Smartphone size={17} aria-hidden="true" /></button></span></div>
          <button type="button" className="website-preview-replay" onClick={() => { previewElement?.scrollTo({ top: 0, behavior: 'instant' }); setPreviewOpened(false); setPreviewReplay(current => current + 1); }}>Replay opening</button>
          <div ref={setPreviewElement} className={`invitation-preview-device ${previewMode}`} tabIndex={0} aria-label={`${previewMode} invitation preview; scroll to see all sections`}>
            {document && (previewOpened ? <>
              {previewElement && <div className="preview-scroll-celebration"><ScrollCelebration palette={document.theme.palette_id} scrollRoot={previewElement} /></div>}
              <InvitationDocument document={document} eventName={event.name} eventId={event.id} preview fromEnvelope />
            </> : <InvitationEntrance key={previewReplay} document={document} eventName={event.name} text={seal.text} imagePath={seal.imagePath} assetWarning={false} onOpen={() => setPreviewOpened(true)} preview />)}
          </div>
        </div>
      </section>
      <nav className="website-mobile-shortcuts" aria-label="Quick navigation">
        <button type="button" aria-controls="website-editor-heading" onClick={() => { setIsEditorCollapsed(false); goToBuilderSection(editorHeadingRef.current); }}><LayoutTemplate size={16} aria-hidden="true" /> Editor</button>
        <button type="button" aria-controls="website-live-preview" onClick={() => goToBuilderSection(livePreviewRef.current)}><Eye size={16} aria-hidden="true" /> Preview</button>
      </nav>
      <Modal isOpen={Boolean(previewedGalleryAsset)} onClose={() => setPreviewedGalleryAsset(null)} className="website-image-preview-modal">
        {previewedGalleryAsset && <div className="website-image-preview"><img src={getPhotoUrl(previewedGalleryAsset.storage_path)} alt={previewedGalleryAsset.original_filename} /><div><p>{previewedGalleryAsset.original_filename}</p><button type="button" onClick={() => setPreviewedGalleryAsset(null)}><X size={16} aria-hidden="true" /> Close preview</button><button type="button" className="delete-preview-image" disabled={deletingAssetId !== null} onClick={() => { setAssetToDelete(previewedGalleryAsset); setPreviewedGalleryAsset(null); }}><Trash2 size={16} aria-hidden="true" /> Delete image</button></div></div>}
      </Modal>
      <Modal isOpen={isCoverPreviewOpen} onClose={() => setIsCoverPreviewOpen(false)} className="website-image-preview-modal">
        {coverPhotoUrl && <div className="website-image-preview"><img src={coverPhotoUrl} alt="Invitation cover preview" /><div><p>Cover photo</p><button type="button" onClick={() => setIsCoverPreviewOpen(false)}><X size={16} aria-hidden="true" /> Close preview</button><button type="button" className="delete-preview-image" disabled={isUploadingCover || isRemovingCover} onClick={removeCover}>{isRemovingCover ? <span className="website-photo-progress" role="status"><LoaderCircle size={16} aria-hidden="true" /> Removing cover...</span> : <><Trash2 size={16} aria-hidden="true" /> Remove cover</>}</button></div></div>}
      </Modal>
      <Modal isOpen={isEnvelopePreviewOpen} onClose={() => setIsEnvelopePreviewOpen(false)} className="website-envelope-preview-modal" ariaLabel="Preview envelope opening">
        {document && <InvitationEntrance document={document} eventName={event.name} text={seal.text} imagePath={seal.imagePath} assetWarning={false} onOpen={() => setIsEnvelopePreviewOpen(false)} preview />}
        <button type="button" className="website-envelope-preview-close" onClick={() => setIsEnvelopePreviewOpen(false)}>Close preview</button>
      </Modal>
      <Modal isOpen={Boolean(assetToDelete)} onClose={() => { if (!deletingAssetId) setAssetToDelete(null); }} className="website-unsaved-modal" ariaLabel={`Delete invitation ${assetToDelete?.asset_usage === 'music' ? 'music' : 'photo'}`}>
        <h2>Delete invitation {assetToDelete?.asset_usage === 'music' ? 'music' : 'photo'}?</h2>
        <p>This permanently deletes {assetToDelete?.original_filename} immediately. If it is used on your published invitation, it may disappear there before you publish a replacement.</p>
        <div>
          <button type="button" disabled={deletingAssetId !== null} onClick={() => setAssetToDelete(null)}>Cancel</button>
          <button type="button" disabled={deletingAssetId !== null} onClick={() => { if (assetToDelete) void deleteInvitationImage(assetToDelete); }}>{deletingAssetId ? 'Deleting...' : assetToDelete?.asset_usage === 'music' ? 'Delete music' : 'Delete photo'}</button>
        </div>
      </Modal>
      <Modal isOpen={blocker.state === 'blocked'} onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }} className="website-unsaved-modal" ariaLabel="Unsaved invitation changes">
        <h2>Leave without saving?</h2>
        <p>{isUploadingMusic ? 'Music is still uploading. Leaving may discard your selection.' : 'Your invitation draft has unsaved changes. Save Draft before leaving to keep them.'}</p>
        <div>
          <button type="button" onClick={() => { if (blocker.state === 'blocked') blocker.reset(); }}>Keep editing</button>
          <button type="button" onClick={() => { if (blocker.state === 'blocked') blocker.proceed(); }}>Leave without saving</button>
        </div>
      </Modal>
    </main>
  );
};

export default WebsiteBuilder;