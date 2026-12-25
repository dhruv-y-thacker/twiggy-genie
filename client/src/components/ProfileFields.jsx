import { ALLERGENS, CITIES, DIETS } from '../options.js';

export const emptyProfile = { name: '', diet: 'veg', allergens: [], budget: 500, address: { text: '', city: 'Bengaluru' } };

/** Used by sign up and by the profile page. */
export function ProfileFields({ value, onChange }) {
  const set = (field) => (event) => onChange({ ...value, [field]: event.target.value });
  const setAddress = (field) => (event) => onChange({ ...value, address: { text: value.address.text, city: value.address.city, [field]: event.target.value } });
  const toggle = (allergen) =>
    onChange({
      ...value,
      allergens: value.allergens.includes(allergen) ? value.allergens.filter((a) => a !== allergen) : [...value.allergens, allergen],
    });

  return (
    <>
      <label>Name<input required maxLength={80} autoComplete="name" value={value.name} onChange={set('name')} /></label>
      <label>
        What do you eat?
        <select value={value.diet} onChange={set('diet')}>
          {DIETS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Allergies</legend>
        <p className="hint">Dishes with these are always blocked, whatever is said in chat.</p>
        <div className="chips">
          {ALLERGENS.map((a) => (
            <label key={a.value} className="chip">
              <input type="checkbox" checked={value.allergens.includes(a.value)} onChange={() => toggle(a.value)} />
              {a.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pair">
        <label>City
          <select value={value.address.city} onChange={setAddress('city')}>
            {CITIES.map((city) => <option key={city}>{city}</option>)}
          </select>
        </label>
        <label>Usual budget (₹)<input type="number" required min={1} max={100000} value={value.budget} onChange={set('budget')} /></label>
      </div>
      <label>Delivery address<input required minLength={3} maxLength={200} autoComplete="street-address" value={value.address.text} onChange={setAddress('text')} /></label>
    </>
  );
}

export const toRequest = (profile) => ({ ...profile, budget: Number(profile.budget) });
