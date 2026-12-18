import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, parsePlace } from '../../utils/googleMaps';
import { fallbackAddressSuggestions } from '../../utils/fallbackMap';

// Address input with Google Places suggestions while typing (primary).
// If Google cannot load, previous OpenStreetMap suggestions are the fallback.
export default function AddressAutocomplete({ value, onChange, onPlaceSelect, placeholder, className, required }) {
  const inputRef = useRef(null);
  const callbackRef = useRef(onPlaceSelect);
  callbackRef.current = onPlaceSelect;
  const [googleFailed, setGoogleFailed] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const timerRef = useRef(null);

  useEffect(() => {
    let listener;
    loadGoogleMaps().then((maps) => {
      if (!inputRef.current) return;
      const autocomplete = new maps.places.Autocomplete(inputRef.current, {
        fields: ['formatted_address', 'address_components', 'geometry', 'name'],
        types: ['address'],
      });
      listener = autocomplete.addListener('place_changed', () => {
        const parsed = parsePlace(autocomplete.getPlace());
        if (parsed) callbackRef.current?.(parsed);
      });
    }).catch(() => setGoogleFailed(true));
    return () => { if (listener) window.google?.maps?.event?.removeListener(listener); };
  }, []);

  const handleChange = (text) => {
    onChange(text);
    if (!googleFailed) return;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try { setSuggestions(await fallbackAddressSuggestions(text)); }
      catch { setSuggestions([]); }
    }, 450);
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        required={required}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className={className}
      />
      {googleFailed && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {suggestions.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                onClick={() => { setSuggestions([]); onChange(s.address); callbackRef.current?.(s); }}
              >
                {s.address}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
