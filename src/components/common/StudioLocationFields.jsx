import { useState } from 'react';
import AddressAutocomplete from './AddressAutocomplete';
import StudioLocationPicker from './StudioLocationPicker';

// Shared studio location fields for every admin add/edit form (manual add /
// registration and edit studio): Places Autocomplete on the address (Google
// primary, OpenStreetMap suggestions only if Google fails), selecting a
// suggestion fills address/city/state/ZIP + latitude/longitude and opens the
// map, the pin is draggable for the exact spot, and "Use current location"
// in the picker reverse-geocodes GPS into the fields.
//
// value: { address, zip, city, state, latitude, longitude }
// onChange(patch): merge the patch into the parent form state.
const inputClass = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white';

export default function StudioLocationFields({ value, onChange, required = false, idPrefix = 'studio-location' }) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { address = '', zip = '', city = '', state = '', latitude = null, longitude = null } = value || {};

  const handlePlaceSelect = (place) => {
    if (!place) return;
    onChange({
      address: place.address || address,
      zip: place.zip ? String(place.zip) : zip,
      city: place.city || city,
      state: place.state || state,
      latitude: place.latitude ?? latitude,
      longitude: place.longitude ?? longitude,
    });
    setPickerOpen(true);
  };

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor={`${idPrefix}-address`}>
            Street address{required ? ' *' : ''}
          </label>
          <AddressAutocomplete
            id={`${idPrefix}-address`}
            required={required}
            value={address}
            // Typing a different address invalidates the old pin; selecting a
            // suggestion (or dragging the pin) sets fresh coordinates.
            onChange={(text) => onChange({ address: text, latitude: null, longitude: null })}
            onPlaceSelect={handlePlaceSelect}
            placeholder="Start typing your address..."
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor={`${idPrefix}-zip`}>
            ZIP / PIN code{required ? ' *' : ''}
          </label>
          <input
            id={`${idPrefix}-zip`}
            type="text"
            autoComplete="postal-code"
            required={required}
            value={zip}
            onChange={(e) => onChange({ zip: e.target.value.replace(/[^A-Za-z0-9 -]/g, '').slice(0, 12) })}
            placeholder="e.g. 10012 or 90210"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor={`${idPrefix}-city`}>
            City
          </label>
          <input
            id={`${idPrefix}-city`}
            type="text"
            autoComplete="address-level2"
            value={city}
            onChange={(e) => onChange({ city: e.target.value })}
            placeholder="City"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor={`${idPrefix}-state`}>
            State
          </label>
          <input
            id={`${idPrefix}-state`}
            type="text"
            autoComplete="address-level1"
            value={state}
            onChange={(e) => onChange({ state: e.target.value })}
            placeholder="State"
            className={inputClass}
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">Shop location (optional)</span>
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-700"
          >
            {pickerOpen ? 'Hide map' : 'Select on map'}
          </button>
        </div>
        {pickerOpen && (
          <StudioLocationPicker
            latitude={latitude}
            longitude={longitude}
            address={address}
            zip={zip}
            onLocationChange={(patch) => onChange(patch)}
            onConfirm={({ lat, lng }) => { onChange({ latitude: lat, longitude: lng }); setPickerOpen(false); }}
          />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <input
            type="number"
            step="any"
            min="-90"
            max="90"
            aria-label="Latitude (optional)"
            value={latitude ?? ''}
            onChange={(e) => onChange({ latitude: e.target.value === '' ? null : Number(e.target.value) })}
            placeholder="Latitude (optional)"
            className={inputClass}
          />
          <input
            type="number"
            step="any"
            min="-180"
            max="180"
            aria-label="Longitude (optional)"
            value={longitude ?? ''}
            onChange={(e) => onChange({ longitude: e.target.value === '' ? null : Number(e.target.value) })}
            placeholder="Longitude (optional)"
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}
