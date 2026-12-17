import React from 'react';
import { SearchSelect } from './SearchSelect';

export interface FilterButtonOption {
  value: string;
  label: string;
}

export interface FilterButtonProps {
  /** Shown on the button: "Priority", then "Priority: High" once picked. */
  label: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  options: FilterButtonOption[];
  searchPlaceholder?: string;
  className?: string;
}

const BASE =
  'h-8 max-w-[220px] rounded-[3px] border px-3 text-[14px] font-medium transition-colors focus:outline-none';
const IDLE = 'border-[#DFE1E6] bg-white text-[#42526E] hover:bg-[#F4F5F7]';
const ACTIVE = 'border-[#4C9AFF] bg-[#DEEBFF] text-[#0747A6] hover:bg-[#B3D4FF]';

/**
 * A Jira-style filter button for filter bars: a compact button with the field name that opens a
 * searchable list. When a value is chosen it turns blue and shows "Field: Value", with × to clear.
 */
export const FilterButton: React.FC<FilterButtonProps> = ({ label, value, onChange, options, searchPlaceholder, className = '' }) => {
  const active = Boolean(value);
  return (
    <SearchSelect
      aria-label={`Filter by ${label.toLowerCase()}`}
      value={value ?? ''}
      onChange={onChange}
      options={options}
      placeholder={label}
      searchPlaceholder={searchPlaceholder ?? `Search ${label.toLowerCase()}…`}
      clearable={active}
      className={`inline-block ${className}`}
      buttonClassName={`${BASE} ${active ? ACTIVE : IDLE}`}
      renderTrigger={(selected) =>
        selected ? (
          <>
            {label}: <span className="font-semibold">{selected.label}</span>
          </>
        ) : (
          label
        )
      }
    />
  );
};
