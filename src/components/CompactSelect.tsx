import {
  Button,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from "react-aria-components";
import { ChevronDown } from "lucide-react";
import "./CompactSelect.css";

export interface CompactSelectOption {
  id: string;
  label: string;
}

interface CompactSelectProps {
  ariaLabel: string;
  value: string;
  options: readonly CompactSelectOption[];
  onChange: (value: string) => void;
  className?: string;
}

export function CompactSelect({
  ariaLabel,
  value,
  options,
  onChange,
  className,
}: CompactSelectProps) {
  return (
    <Select
      className={className ? `compact-select ${className}` : "compact-select"}
      aria-label={ariaLabel}
      selectedKey={value}
      onSelectionChange={(key) => {
        if (key !== null) {
          onChange(String(key));
        }
      }}
    >
      <Button className="compact-select__trigger">
        <SelectValue className="compact-select__value" />
        <ChevronDown size={12} aria-hidden="true" />
      </Button>
      <Popover className="compact-select__popover" placement="bottom start">
        <ListBox className="compact-select__listbox">
          {options.map((option) => (
            <ListBoxItem
              key={option.id}
              id={option.id}
              className="compact-select__item"
            >
              {option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
