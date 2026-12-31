import AddressAutocomplete from './AddressAutocomplete';
import StudioLocationPicker from './StudioLocationPicker';

// Shared studio location fields for every admin add/edit form (manual add /
// registration and edit studio): Places Autocomplete on the address (Google
// primary, OpenStreetMap suggestions only if Google fails), selecting a
// suggestion fills address/city/state/ZIP + latitude/longitude, and the map
// below is always shown with an always-draggable pin (no optional toggle).
// With no address/coordinates the map opens on the current location and
// reverse-geocodes the address fields; dragging the pin does the same.
// Coordinates are required to submit (enforced by the parent forms).
//
// value: { address, zip, city, state, latitude, longitude }
// onChange(patch): merge the patch into the parent form state.
const inputClass = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white';

export default function StudioLocationFields({ value, onChange, required = false, idPrefix = 'studio-location' }) {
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
        <span className="block text-xs font-semibold text-slate-700">Shop location on map *</span>
        <StudioLocationPicker
          latitude={latitude}
          longitude={longitude}
          address={address}
          zip={zip}
          city={city}
          state={state}
          onLocationChange={(patch) => onChange(patch)}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <input
            type="number"
            step="any"
            min="-90"
            max="90"
            aria-label="Latitude"
            value={latitude ?? ''}
            onChange={(e) => onChange({ latitude: e.target.value === '' ? null : Number(e.target.value) })}
            placeholder="Latitude *"
            className={inputClass}
          />
          <input
            type="number"
            step="any"
            min="-180"
            max="180"
            aria-label="Longitude"
            value={longitude ?? ''}
            onChange={(e) => onChange({ longitude: e.target.value === '' ? null : Number(e.target.value) })}
            placeholder="Longitude *"
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}
