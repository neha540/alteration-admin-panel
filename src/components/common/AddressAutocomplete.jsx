import { useEffect, useRef } from 'react';
import { loadGoogleMaps, parsePlace } from '../../utils/googleMaps';

// Address input with Google Places suggestions while typing. Selecting a
// suggestion returns the formatted address, city/state/ZIP and lat/lng.
export default function AddressAutocomplete({ value, onChange, onPlaceSelect, placeholder, className, required }) {
  const inputRef = useRef(null);
  const callbackRef = useRef(onPlaceSelect);
  callbackRef.current = onPlaceSelect;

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
    }).catch(() => {});
    return () => { if (listener) window.google?.maps?.event?.removeListener(listener); };
  }, []);

  return (
    <input
      ref={inputRef}
      type="text"
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete="off"
      className={className}
    />
  );
}
