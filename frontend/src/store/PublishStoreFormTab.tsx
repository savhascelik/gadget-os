import React, { useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, Store, Trash2, Upload, Wand2 } from 'lucide-react';
import { generateGadgetVectorIconSvg } from '../ai/iconGenerator';
import {
  backendClient,
  resolveMediaPreviewUrl,
  type DesktopGadgetRecord,
  type SessionState,
  type StoreCategory,
} from '../api/backendClient';
import type { FrontendEnv } from '../config/env';
import { GadgetIcon } from '../desktop/GadgetIcon';
import { inferGadgetStoreCategory, PUBLISHABLE_STORE_CATEGORIES } from './storeCategories';
import { rasterizeSvgToPngDataUrl, rasterizeUploadedImageFile } from './svgToPngRasterizer';

export interface PublishStoreFormTabProps {
  record: DesktopGadgetRecord;
  session: SessionState | null;
  isLight: boolean;
  cfg: FrontendEnv;
  onRecordUpdated: (updated: DesktopGadgetRecord) => void;
  onRequireAuthForPublish: () => void;
  onOpenInStore?: (storeSlug: string) => void;
}

export const PublishStoreFormTab: React.FC<PublishStoreFormTabProps> = ({
  record,
  session,
  isLight,
  cfg,
  onRecordUpdated,
  onRequireAuthForPublish,
  onOpenInStore,
}) => {
  const [category, setCategory] = useState<StoreCategory>(() =>
    record.visibility === 'public_store' && record.category
      ? record.category
      : record.category && record.category !== 'productivity'
        ? record.category
        : inferGadgetStoreCategory(`${record.slug} ${record.title}`)
  );
  const [description, setDescription] = useState(record.storeDescription || record.subtitle || '');
  const [iconMediaId, setIconMediaId] = useState<string | null>(record.iconMediaId ?? null);
  const [iconPreviewSrc, setIconPreviewSrc] = useState<string | null>(record.iconUrl ?? null);
  const [screenshots, setScreenshots] = useState<Array<{ url: string; preview: string }>>(() =>
    (record.screenshotUrls ?? []).map((u) => ({ url: u, preview: resolveMediaPreviewUrl(u) }))
  );
  const [generatingIcon, setGeneratingIcon] = useState(false);
  const [uploadingShot, setUploadingShot] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(record.storeSlug ?? null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canPublish = Boolean(session?.permissions?.can_publish_store);
  const labelCls = `mb-1.5 block font-mono text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`;
  const inputCls = isLight
    ? 'w-full rounded-lg border border-slate-900/15 bg-white px-3 py-2 text-xs text-[#0F172A] focus:border-emerald-600/50 focus:outline-none'
    : 'w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-xs text-zinc-100 focus:border-emerald-500/50 focus:outline-none';

  const handleGenerateAiIcon = async () => {
    setGeneratingIcon(true);
    setErrorMsg(null);
    try {
      const { svgMarkup } = await generateGadgetVectorIconSvg(record.spec, cfg);
      const svgPreviewUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
      const pngDataUrl = await rasterizeSvgToPngDataUrl(svgMarkup, 512);
      const uploaded = await backendClient.uploadMediaBase64({
        dataBase64: pngDataUrl,
        mimeType: 'image/png',
        purpose: 'icon',
      });
      setIconMediaId(uploaded.mediaId);
      setIconPreviewSrc(svgPreviewUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingIcon(false);
    }
  };

  const handleCustomIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGeneratingIcon(true);
    setErrorMsg(null);
    try {
      const { dataUrl, mimeType } = await rasterizeUploadedImageFile(file, { square: true });
      const uploaded = await backendClient.uploadMediaBase64({ dataBase64: dataUrl, mimeType, purpose: 'icon' });
      setIconMediaId(uploaded.mediaId);
      setIconPreviewSrc(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingIcon(false);
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, Math.max(0, 4 - screenshots.length));
    if (files.length === 0) return;
    setUploadingShot(true);
    setErrorMsg(null);
    try {
      for (const file of files) {
        const { dataUrl, mimeType } = await rasterizeUploadedImageFile(file, { maxWidth: 1280 });
        const uploaded = await backendClient.uploadMediaBase64({ dataBase64: dataUrl, mimeType, purpose: 'screenshot' });
        setScreenshots((prev) => [...prev, { url: uploaded.url, preview: dataUrl }].slice(0, 4));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingShot(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPublish) {
      onRequireAuthForPublish();
      return;
    }
    setPublishing(true);
    setErrorMsg(null);
    try {
      const res = await backendClient.publishGadgetToStore(record, {
        category,
        storeDescription: description.trim() || record.subtitle,
        iconMediaId,
        screenshotUrls: screenshots.map((s) => s.url),
      });
      setPublishedSlug(res.storeSlug);
      onRecordUpdated(res.gadget);
      onOpenInStore?.(res.storeSlug);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <form onSubmit={handlePublish} className="space-y-5">
      {errorMsg && (
        <div role="alert" className={`rounded-lg border px-3.5 py-2.5 text-xs ${isLight ? 'border-red-500/35 bg-red-50 text-red-800' : 'border-red-500/35 bg-red-500/12 text-red-200'}`}>
          {errorMsg}
        </div>
      )}

      {publishedSlug && (
        <div className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${isLight ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46]' : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200'}`}>
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 size={14} strokeWidth={1.5} />
            <span>Live in Gadget Store (/store/{publishedSlug})</span>
          </span>
          {onOpenInStore && (
            <button type="button" onClick={() => onOpenInStore(publishedSlug)} className="rounded-md border border-current/35 px-2.5 py-1 font-medium hover:bg-emerald-500/15">
              View Store Page
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls}>Store Category</label>
          <select aria-label="Store Category" value={category} onChange={(e) => setCategory(e.target.value as StoreCategory)} className={inputCls}>
            {PUBLISHABLE_STORE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>App Icon Studio (512x512 PNG)</label>
          <div className="flex flex-wrap items-center gap-2">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border ${isLight ? 'border-slate-900/12 bg-slate-50' : 'border-white/10 bg-[#0B0D11]'}`}>
              {iconPreviewSrc ? (
                <img src={iconPreviewSrc} alt="Generated App Icon" data-testid="publish-icon-preview" className="h-full w-full object-cover" />
              ) : (
                <GadgetIcon name={record.iconName} size={20} strokeWidth={1.5} />
              )}
            </div>
            <button
              type="button"
              disabled={generatingIcon}
              data-testid="publish-generate-ai-icon-btn"
              onClick={handleGenerateAiIcon}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                isLight ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46] hover:bg-emerald-100' : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              {generatingIcon ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} strokeWidth={1.5} />}
              <span>Generate AI Vector Icon</span>
            </button>
            <label className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition ${isLight ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100' : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'}`}>
              <Upload size={12} strokeWidth={1.5} />
              <span>Upload</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleCustomIconUpload} className="hidden" />
            </label>
          </div>
        </div>
      </div>

      <div>
        <label className={labelCls}>Store Description</label>
        <textarea
          rows={4}
          aria-label="Store Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Explain what this Hybrid AI Gadget solves and how it runs locally for $0.00..."
          className={inputCls}
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className={`font-mono text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>Screenshots ({screenshots.length}/4)</label>
          {screenshots.length < 4 && (
            <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${isLight ? 'border-sky-600/35 bg-sky-50 text-sky-800 hover:bg-sky-100' : 'border-sky-400/30 bg-sky-400/10 text-sky-200 hover:bg-sky-400/20'}`}>
              {uploadingShot ? <Loader2 size={11} className="animate-spin" /> : <ImagePlus size={11} strokeWidth={1.5} />}
              <span>Add Screenshot</span>
              <input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={handleScreenshotUpload} className="hidden" />
            </label>
          )}
        </div>

        {screenshots.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {screenshots.map((shot, idx) => (
              <div key={`${shot.url}_${idx}`} className={`group relative h-24 overflow-hidden rounded-xl border ${isLight ? 'border-slate-900/10 bg-slate-50' : 'border-white/10 bg-[#0B0D11]'}`}>
                <img src={shot.preview} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label="Remove screenshot"
                  onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute right-1.5 top-1.5 rounded-md bg-black/75 p-1 text-red-300 opacity-0 transition group-hover:opacity-100"
                >
                  <Trash2 size={11} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={publishing}
        data-testid="publish-submit-store-btn"
        className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
          isLight ? 'border-emerald-600/45 bg-emerald-600 text-white hover:bg-emerald-700' : 'border-emerald-500/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
        }`}
      >
        {publishing ? <Loader2 size={14} className="animate-spin" /> : <Store size={14} strokeWidth={1.5} />}
        <span>{!canPublish ? 'Create Free Account (+50 cr) to Publish' : 'Publish to Gadget Store'}</span>
      </button>
    </form>
  );
};
