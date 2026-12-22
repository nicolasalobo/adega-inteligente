import { countryNames } from "@/lib/countries";

export function CountryOptions({ id }: { id: string }) {
  return <datalist id={id}>{countryNames.map((country) => <option key={country} value={country} />)}</datalist>;
}
