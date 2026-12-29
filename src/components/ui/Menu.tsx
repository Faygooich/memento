import { Check } from "@/components/icons";
import { DropdownMenu as Menu, Popover as Pop } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const surface = "clipping menu-motion z-50 text-ink focus:outline-none";
const item =
  "flex min-h-10 items-center gap-2.5 rounded-control px-2.5 outline-none select-none data-highlighted:bg-surface-2 " +
  "data-disabled:opacity-50 [&_.icon]:size-4";

export const MenuRoot = Menu.Root;
export const MenuTrigger = Menu.Trigger;

export const MenuContent = ({ className, ...props }: ComponentProps<typeof Menu.Content>) => (
  <Menu.Portal>
    <Menu.Content
      align="end"
      sideOffset={6}
      collisionPadding={12}
      {...props}
      className={cn(surface, "min-w-52", className)}
    />
  </Menu.Portal>
);
export const MenuItem = ({ danger, className, ...props }: ComponentProps<typeof Menu.Item> & { danger?: boolean }) => (
  <Menu.Item {...props} className={cn(item, danger && "text-danger", className)} />
);
export const MenuRadioGroup = Menu.RadioGroup;
export const MenuRadioItem = ({ children, ...props }: ComponentProps<typeof Menu.RadioItem>) => (
  <Menu.RadioItem {...props} className={cn(item, "pr-9 relative")}>
    {children}
    <Menu.ItemIndicator className="absolute right-2.5">
      <Check className="text-accent" aria-hidden />
    </Menu.ItemIndicator>
  </Menu.RadioItem>
);
export const MenuSeparator = () => <Menu.Separator className="my-1 h-px bg-line" />;

export const PopoverRoot = Pop.Root;
export const PopoverTrigger = Pop.Trigger;
export const PopoverContent = ({
  className,
  children,
  ...props
}: ComponentProps<typeof Pop.Content> & { children: ReactNode }) => (
  <Pop.Portal>
    <Pop.Content
      align="start"
      sideOffset={6}
      collisionPadding={12}
      {...props}
      className={cn(surface, "p-2", className)}
    >
      {children}
    </Pop.Content>
  </Pop.Portal>
);
