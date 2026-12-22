import { ImagePlus, X } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { uploadImage } from '../services/api';
import type { PhotoReference } from '../types/kvt';

const preset3dAssets: Record<string, string> = {
  'depot-check-in': '3d-depot-shorepower.jpg',
  truck: '3d-urban-dawn.jpg',
  tangerines: 'food-tangerines.jpg',
  dairy: 'food-dairy.jpg',
  seafood: 'food-hairtail.jpg',
  'pre-load-check': '3d-pallet-scanner.jpg',
};

export function SamplePhoto({ photo, className = '' }: { photo: PhotoReference | { preset: 'truck'; alt: string }; className?: string }) {
  const url = ('url' in photo && photo.url)
    ? photo.url
    : `${import.meta.env.BASE_URL}${preset3dAssets[photo.preset ?? 'pre-load-check'] ?? '3d-pallet-scanner.jpg'}`;
  return <img className={`photo ${className}`} src={url} alt={photo.alt} />;
}

interface Props {
  label: string;
  photo?: PhotoReference;
  samples: { label: string; photo: PhotoReference }[];
  children?: ReactNode;
  onChange: (value?: PhotoReference) => void;
  onSelectSample?: (value: PhotoReference) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function ImageUploadField({ label, photo, samples, children, onChange, onSelectSample, onBusyChange }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function handleFile(file?: File) {
    if (!file) return;
    setError(''); setBusy(true); onBusyChange?.(true);
    try { onChange({ url: await uploadImage(file), alt: file.name }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The photo could not be opened.'); }
    finally { setBusy(false); onBusyChange?.(false); }
  }
  return <div className="upload-field">
    <div className="field-title">{label}</div>
    {samples.length > 0 && <div className="sample-buttons" aria-label={`${label} samples`}>
      {samples.map(sample => <button key={sample.label} type="button" disabled={busy} aria-pressed={(!!photo?.url && photo.url === sample.photo.url) || (!!photo?.preset && photo.preset === sample.photo.preset)} onClick={() => { setError(''); onChange(sample.photo); onSelectSample?.(sample.photo); }}>
        <SamplePhoto photo={sample.photo} className="sample-thumb" /><span>{sample.label}</span>
      </button>)}
    </div>}
    {children}
    <div className="upload-row">
      {photo && <SamplePhoto photo={photo} className="upload-preview" />}
      <label className="button secondary upload-button" htmlFor={id}><ImagePlus size={16} />{busy ? 'Preparing…' : 'Upload'}</label>
      <input className="sr-only" id={id} aria-label={label} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" disabled={busy} onChange={event => { void handleFile(event.target.files?.[0]); event.target.value = ''; }} />
      {photo && <button className="icon-button" type="button" aria-label="Remove photo" disabled={busy} onClick={() => onChange(undefined)}><X size={17} /></button>}
    </div>
    {error && <p className="inline-error" role="alert">{error}</p>}
  </div>;
}
