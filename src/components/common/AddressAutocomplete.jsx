import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, parsePlace } from '../../utils/googleMaps';
import { fallbackAddressSuggestions } from '../../utils/fallbackMap';

// Address input with Google Places suggestions while typing (primary).
// Suggestions are fetched programmatically (AutocompleteService) and shown
// in our own dropdown. The Google Places *widget* is deliberately NOT used:
// when the API key is rejected (referrer restriction / API not enabled /
// billing), the widget writes "Oops! Something went wrong." into the input
// itself and blocks typing. With the service API, any Google failure is
// silent: manual typing always works and OpenStreetMap suggestions take over.
export default function AddressAutocomplete({ value, onChange, onPlaceSelect, placeholder, className, required, id }) {
  const callbackRef = useRef(onPlaceSelect);
  callbackRef.current = onPlaceSelect;
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const timerRef = useRef(null);
  const serviceRef = useRef(null);
  const detailsRef = useRef(null);
  const tokenRef = useRef(null);
  const failedRef = useRef(false);
  const requestRef = useRef(0);

  const markGoogleFailed = () => {
    failedRef.current = true;
  };

  useEffect(() => {
    let cancelled = false;
    const onAuthFailure = () => { if (!cancelled) markGoogleFailed(); };
    window.addEventListener('google-maps-auth-failure', onAuthFailure);
    loadGoogleMaps().then((maps) => {
      if (cancelled) return;
      serviceRef.current = new maps.places.AutocompleteService();
      detailsRef.current = new maps.places.PlacesService(document.createElement('div'));
      tokenRef.current = new maps.places.AutocompleteSessionToken();
    }).catch(() => { if (!cancelled) markGoogleFailed(); });
    return () => {
      cancelled = true;
      window.removeEventListener('google-maps-auth-failure', onAuthFailure);
      clearTimeout(timerRef.current);
    };
  }, []);

  const fetchFallback = async (text, requestId) => {
    try {
      const results = await fallbackAddressSuggestions(text);
      if (requestRef.current !== requestId) return;
      setSuggestions(results.map((s) => ({ ...s, label: s.address, source: 'fallback' })));
      setOpen(results.length > 0);
    } catch {
      if (requestRef.current === requestId) setSuggestions([]);
    }
  };

  const fetchSuggestions = (text) => {
    const requestId = ++requestRef.current;
    if (text.trim().length < 3) { setSuggestions([]); setOpen(false); return; }
    if (failedRef.current || !serviceRef.current) { fetchFallback(text, requestId); return; }
    serviceRef.current.getPlacePredictions(
      { input: text, types: ['address'], sessionToken: tokenRef.current || undefined },
      (predictions, status) => {
        if (requestRef.current !== requestId) return;
        if (status === 'OK' && predictions?.length) {
          setSuggestions(predictions.map((p) => ({ label: p.description, placeId: p.place_id, source: 'google' })));
          setOpen(true);
        } else if (status === 'ZERO_RESULTS') {
          setSuggestions([]);
          setOpen(false);
        } else {
          // REQUEST_DENIED / OVER_QUERY_LIMIT / INVALID_REQUEST etc:
          // key or API problem. Never show Google's error in the field;
          // switch to fallback suggestions for this and later typing.
          markGoogleFailed();
          fetchFallback(text, requestId);
        }
      },
    );
  };

  const handleChange = (text) => {
    onChange(text);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => fetchSuggestions(text), 300);
  };

  const handleSelect = (suggestion) => {
    setSuggestions([]);
    setOpen(false);
    if (suggestion.source !== 'google' || !detailsRef.current) {
      onChange(suggestion.address || suggestion.label);
      callbackRef.current?.(suggestion);
      return;
    }
    detailsRef.current.getDetails(
      {
        placeId: suggestion.placeId,
        fields: ['formatted_address', 'address_components', 'geometry', 'name'],
        sessionToken: tokenRef.current || undefined,
      },
      (place, status) => {
        // Session ends after a details call; start a fresh one.
        if (window.google?.maps?.places) {
          tokenRef.current = new window.google.maps.places.AutocompleteSessionToken();
        }
        const parsed = status === 'OK' ? parsePlace(place) : null;
        if (parsed) {
          onChange(parsed.address);
          callbackRef.current?.(parsed);
        } else {
          // Details failed: keep the chosen text, manual entry still works.
          onChange(suggestion.label);
          if (status !== 'OK') markGoogleFailed();
        }
      },
    );
  };

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        required={required}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => { if (suggestions.length > 0) setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
        placeholder={placeholder}
        autoComplete="off"
        className={className}
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {suggestions.map((s, i) => (
            <li key={s.placeId || i}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(s)}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
