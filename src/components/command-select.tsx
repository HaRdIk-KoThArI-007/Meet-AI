import { ReactNode, useState } from "react";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandEmpty,
  CommandSeparator,
  CommandShortcut,
  CommandResponsiveDialog,
} from "@/components/ui/command";

import { ChevronsUpDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

interface Props {
  options: Array<{
    id: string;
    label: string;
    children: ReactNode;
  }>;
  onSelect: (value: string) => void;
  onSearch: (value: string) => void;
  value: string;
  placeholder?: string;
  isSearchable?: boolean;
  className?: string;
}

export const CommandSelect = ({
  options,
  onSelect,
  onSearch,
  value,
  placeholder,
  isSearchable,
  className,
}: Props) => {
  const [open, setOpen] = useState(false);
  const selectedOption = options.find((option) => option.id === value);

  const handleOpenChange =(open : boolean) => {
    onSearch?.("");
    setOpen(open);

  };


  return (
    <>
      <Button
        onClick={() => setOpen((true))}
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          "h-9 justify-between font-normal px-2",
          !selectedOption && "text-muted-foreground",
          className
        )}
        
      >
        <div className="flex items-center justify-between w-full">
          {selectedOption?.children ?? placeholder}
          <ChevronsUpDownIcon className="size-4" />
        </div>
      </Button>

      <CommandResponsiveDialog 
      shouldFilter={!onSearch}
      open={open} 
      onOpenChange={handleOpenChange}
      >
        <CommandInput placeholder="Search..." onValueChange={onSearch} />
        <CommandList>
          <CommandEmpty>
            <span className="text-sm text-muted-foreground">
              No options found
            </span>
          </CommandEmpty>

          {options.map((option) => (
            <CommandItem
              key={option.id}
              onSelect={() => {
                onSelect(option.id); // changed option.value → option.id
                setOpen(false);
              }}
            >
              {option.children}
            </CommandItem>
          ))}
        </CommandList>
      </CommandResponsiveDialog>
    </>
  );
};
