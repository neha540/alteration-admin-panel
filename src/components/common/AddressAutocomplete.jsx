import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadGoogleMaps, parsePlace } from '../../utils/googleMaps';
import { fallbackAddressSuggestions } from '../../utils/fallbackMap';

// Address input with Google Places API (New) suggestions while typing:
// AutocompleteSuggestion + a session token, fetched programmatically and
// shown in our own dropdown (the Google widget is deliberately NOT used:
// when the key is rejected it writes an error into the input itself).
//
// Accuracy/speed rules:
// - 180ms debounce, suggestions from 2 characters.
// - No country restriction and no address-only type filter: a locality
//   such as "Patrapali, Raigarh" must suggest just like a US street
//   address. (The old legacy call used types:['address'], which filtered
//   villages/areas out and returned ZERO_RESULTS with no fallback.)
// - Location bias only when a position is already available (granted
//   geolocation permission or biasLat/biasLng props); never a restriction.
// - Typing before Google finishes loading waits for it instead of dropping
//   straight to the slow Nominatim fallback; fallback (Photon/Nominatim)
//   is used only when Google actually fails (key/billing/API disabled).
// - Dropdown is portalled to <body> at z-[200] so modal overflow/stacking
//   can never clip or bury it; full keyboard selection.
export default function AddressAutocomplete({
  value, onChange, onPlaceSelect, placeholder, className, required,
  types, autoFocus = false, id, biasLat, biasLng,
}) {
  const callbackRef = useRef(onPlaceSelect);
  callbackRef.current = onPlaceSelect;
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [rect, setRect] = useState(null);
  const inputRef = useRef(null);
  const timerRef = useRef(null);
  const placesRef = useRef(null); // { AutocompleteSuggestion, AutocompleteSessionToken, legacyService, legacyDetails }
  const placesPromiseRef = useRef(null);
  const tokenRef = useRef(null);
  const failedRef = useRef(false);
  const requestRef = useRef(0);
  const biasRef = useRef(null);

  const newSessionToken = () => {
    const Token = placesRef.current?.AutocompleteSessionToken
      || window.google?.maps?.places?.AutocompleteSessionToken;
    tokenRef.current = Token ? new Token() : null;
  };

  const ensurePlaces = () => {
    if (placesRef.current) return Promise.resolve(placesRef.current);
    if (!placesPromiseRef.current) {
      placesPromiseRef.current = (async () => {
        const maps = await loadGoogleMaps();
        let places = maps.places || {};
        if (typeof maps.importLibrary === 'function') {
          try { places = { ...places, ...(await maps.importLibrary('places')) }; } catch { /* legacy below */ }
        }
        placesRef.current = {
          AutocompleteSuggestion: places.AutocompleteSuggestion || null,
          AutocompleteSessionToken: places.AutocompleteSessionToken || null,
          legacyService: places.AutocompleteService ? new places.AutocompleteService() : null,
          legacyDetails: places.PlacesService ? new places.PlacesService(document.createElement('div')) : null,
        };
        if (!placesRef.current.AutocompleteSuggestion && !placesRef.current.legacyService) {
          throw new Error('Places library unavailable');
        }
        newSessionToken();
        return placesRef.current;
      })().catch((err) => {
        placesPromiseRef.current = null;
        failedRef.current = true;
        throw err;
      });
    }
    return placesPromiseRef.current;
  };

  useEffect(() => {
    let cancelled = false;
    const onAuthFailure = () => { if (!cancelled) failedRef.current = true; };
    window.addEventListener('google-maps-auth-failure', onAuthFailure);
    ensurePlaces().catch(() => { });
    // Location bias only if permission was already granted (no prompt).
    if (navigator.permissions?.query && navigator.geolocation) {
      navigator.permissions.query({ name: 'geolocation' }).then((status) => {
        if (status.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => { biasRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude }; },
            () => { }, { timeout: 4000, maximumAge: 300000 },
          );
        }
      }).catch(() => { });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('google-maps-auth-failure', onAuthFailure);
      clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateRect = () => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setRect({ left: r.left, top: r.bottom + 4, width: r.width });
  };

  useEffect(() => {
    if (!open) return undefined;
    updateRect();
    window.addEventListener('scroll', updateRect, true);
    window.addEventListener('resize', updateRect);
    return () => {
      window.removeEventListener('scroll', updateRect, true);
      window.removeEventListener('resize', updateRect);
    };
  }, [open, suggestions.length]);

  const showSuggestions = (list) => {
    setSuggestions(list);
    setHighlight(list.length ? 0 : -1);
    setOpen(list.length > 0);
    if (list.length) updateRect();
  };

  const fetchFallback = async (text, requestId) => {
    try {
      const results = await fallbackAddressSuggestions(text);
      if (requestRef.current !== requestId) return;
      showSuggestions(results.map((s) => ({ ...s, label: s.address, source: 'fallback' })));
    } catch {
      if (requestRef.current === requestId) showSuggestions([]);
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  };

  const fetchSuggestions = async (text) => {
    const requestId = ++requestRef.current;
    if (text.trim().length < 2) { showSuggestions([]); setLoading(false); return; }
    setLoading(true);
    let places = null;
    if (!failedRef.current) {
      try { places = await ensurePlaces(); } catch { places = null; }
    }
    if (requestRef.current !== requestId) return;
    if (!places) { fetchFallback(text, requestId); return; }

    const bias = (Number.isFinite(Number(biasLat)) && Number.isFinite(Number(biasLng)) && biasLat != null && biasLng != null)
      ? { lat: Number(biasLat), lng: Number(biasLng) }
      : biasRef.current;

    if (places.AutocompleteSuggestion) {
      try {
        const request = {
          input: text,
          sessionToken: tokenRef.current || undefined,
          language: 'en',
          // No includedRegionCodes / country restriction on purpose.
          ...(bias ? { locationBias: { center: bias, radius: 50000 } } : {}),
        };
        const { suggestions: results } =
          await places.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (requestRef.current !== requestId) return;
        const list = (results || [])
          .map((s) => s.placePrediction)
          .filter(Boolean)
          .map((p) => ({
            label: p.text?.toString() || p.mainText?.toString() || '',
            placeId: p.placeId,
            prediction: p,
            source: 'google',
          }))
          .filter((s) => s.label);
        setLoading(false);
        if (list.length) showSuggestions(list);
        else fetchFallback(text, requestId); // e.g. a place Google has no match for
        return;
      } catch {
        if (requestRef.current !== requestId) return;
        failedRef.current = true;
        fetchFallback(text, requestId);
        return;
      }
    }

    // Legacy fallback for environments without Places API (New) classes.
    places.legacyService.getPlacePredictions(
      { input: text, sessionToken: tokenRef.current || undefined },
      (predictions, status) => {
        if (requestRef.current !== requestId) return;
        setLoading(false);
        if (status === 'OK' && predictions?.length) {
          showSuggestions(predictions.map((p) => ({ label: p.description, placeId: p.place_id, source: 'google-legacy' })));
        } else if (status === 'ZERO_RESULTS') {
          fetchFallback(text, requestId);
        } else {
          failedRef.current = true;
          fetchFallback(text, requestId);
        }
      },
    );
  };

  const handleChange = (text) => {
    onChange(text);
    clearTimeout(timerRef.current);
    if (text.trim().length < 2) { requestRef.current += 1; showSuggestions([]); setLoading(false); return; }
    setLoading(true);
    timerRef.current = setTimeout(() => fetchSuggestions(text), 180);
  };

  const handleSelect = async (suggestion) => {
    if (!suggestion) return;
    showSuggestions([]);
    setOpen(false);
    if (suggestion.source === 'fallback') {
      onChange(suggestion.address || suggestion.label);
      callbackRef.current?.(suggestion);
      return;
    }
    setLoading(true);
    try {
      if (suggestion.prediction?.toPlace) {
        const place = suggestion.prediction.toPlace();
        await place.fetchFields({
          fields: ['formattedAddress', 'addressComponents', 'location', 'displayName'],
        });
        newSessionToken(); // session ends after the details fetch
        const parsed = parsePlace(place);
        if (parsed) {
          onChange(parsed.address);
          callbackRef.current?.(parsed);
          return;
        }
      }
      if (suggestion.source === 'google-legacy' && placesRef.current?.legacyDetails) {
        const parsed = await new Promise((resolve) => {
          placesRef.current.legacyDetails.getDetails(
            {
              placeId: suggestion.placeId,
              fields: ['formatted_address', 'address_components', 'geometry', 'name'],
              sessionToken: tokenRef.current || undefined,
            },
            (place, status) => resolve(status === 'OK' ? parsePlace(place) : null),
          );
        });
        newSessionToken();
        if (parsed) {
          onChange(parsed.address);
          callbackRef.current?.(parsed);
          return;
        }
      }
      onChange(suggestion.label);
    } catch {
      failedRef.current = true;
      onChange(suggestion.label);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && open && highlight >= 0 && suggestions[highlight]) {
      e.preventDefault();
      handleSelect(suggestions[highlight]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const listboxId = id ? `${id}-suggestions` : undefined;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        required={required}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => { if (suggestions.length > 0) { setOpen(true); updateRect(); } }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && highlight >= 0 && listboxId ? `${listboxId}-${highlight}` : undefined}
        className={className}
      />
      {loading && (
        <span
          aria-label="Loading address suggestions"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600"
        />
      )}
      {open && suggestions.length > 0 && rect && createPortal(
        <ul
          id={listboxId}
          role="listbox"
          style={{ position: 'fixed', left: rect.left, top: rect.top, width: rect.width }}
          className="z-[200] max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {suggestions.map((s, i) => (
            <li key={s.placeId || `${s.label}-${i}`} id={listboxId ? `${listboxId}-${i}` : undefined} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                className={`block w-full px-3 py-2 text-left text-xs text-slate-700 ${i === highlight ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => handleSelect(s)}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
