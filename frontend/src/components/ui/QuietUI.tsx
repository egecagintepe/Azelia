import type { ReactNode } from "react";
import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import * as SliderPrimitive from "@radix-ui/react-slider";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as ToastPrimitive from "@radix-ui/react-toast";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Check, ChevronRight, Radio, X } from "lucide-react";

export function SourceBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "success" | "warning" | "error" | "info";
}) {
  return <span className={`q-badge q-badge-${tone}`}>{label}</span>;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
}: {
  value: T;
  onValueChange: (v: T) => void;
  options: { value: T; label: string }[];
  ariaLabel?: string;
}) {
  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={(v) => onValueChange(v as T)}
      className="q-segmented"
    >
      <TabsPrimitive.List aria-label={ariaLabel} className="q-segmented-list">
        {options.map((opt) => (
          <TabsPrimitive.Trigger key={opt.value} value={opt.value} className="q-segmented-trigger">
            {opt.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  ariaLabel,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <SwitchPrimitive.Root
      className="q-switch"
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      disabled={disabled}
    >
      <SwitchPrimitive.Thumb className="q-switch-thumb" />
    </SwitchPrimitive.Root>
  );
}

export function ListGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="q-list-section">
      {title && <div className="q-list-title">{title}</div>}
      <div className="q-list-group">{children}</div>
    </div>
  );
}

export function ListRow({
  label,
  detail,
  trailing,
  chevron,
  onClick,
}: {
  label: string;
  detail?: string;
  trailing?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`q-list-row ${onClick ? "q-list-row-action" : ""}`}
      onClick={onClick}
    >
      <div className="q-list-row-text">
        <span className="q-list-row-label">{label}</span>
        {detail && <span className="q-list-row-detail">{detail}</span>}
      </div>
      <div className="q-list-row-end">
        {trailing}
        {chevron && <ChevronRight size={16} strokeWidth={1.75} className="q-chevron" />}
      </div>
    </Tag>
  );
}

export function Slider({
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  ariaLabel,
}: {
  value: number[];
  onValueChange: (val: number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  ariaLabel?: string;
}) {
  return (
    <SliderPrimitive.Root
      className="q-slider"
      value={value}
      onValueChange={onValueChange}
      min={min}
      max={max}
      step={step}
      aria-label={ariaLabel}
    >
      <SliderPrimitive.Track className="q-slider-track">
        <SliderPrimitive.Range className="q-slider-range" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="q-slider-thumb" />
    </SliderPrimitive.Root>
  );
}

export function ProgressRing({
  progress,
  size = 40,
  label,
  complete,
}: {
  progress: number;
  size?: number;
  label?: string;
  complete?: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, progress));
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="q-ring-wrap">
      <div className="q-ring" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={complete ? "var(--status-success)" : "var(--accent)"}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - clamped)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <span className="q-ring-icon">
          {complete ? <Check size={14} strokeWidth={2} /> : <Radio size={14} strokeWidth={1.75} />}
        </span>
      </div>
      {label && <span className="q-ring-caption tnum">{label}</span>}
    </div>
  );
}

export function DropdownMenu({
  trigger,
  items,
}: {
  trigger: ReactNode;
  items: { label: string; detail?: string; onSelect: () => void }[];
}) {
  return (
    <DropdownMenuPrimitive.Root>
      <DropdownMenuPrimitive.Trigger asChild>{trigger}</DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content className="q-context-menu" sideOffset={6} align="end">
          {items.map((item) => (
            <DropdownMenuPrimitive.Item
              key={item.label}
              className="q-context-item"
              onSelect={item.onSelect}
            >
              <span>{item.label}</span>
              {item.detail && <span className="q-menu-detail">{item.detail}</span>}
            </DropdownMenuPrimitive.Item>
          ))}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}

export function Tooltip({ content, children }: { content: string; children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={300}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content className="q-tooltip" sideOffset={6}>
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export function Popover({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content className="q-popover" sideOffset={8} align="end">
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

export function Sheet({
  open,
  onOpenChange,
  title,
  trigger,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  trigger?: ReactNode;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="q-sheet-overlay" />
        <DialogPrimitive.Content className="q-sheet">
          <div className="q-sheet-header">
            <DialogPrimitive.Title className="q-sheet-title">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="q-icon-btn" aria-label="Close">
              <X size={16} strokeWidth={1.75} />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ContextMenu({
  trigger,
  items,
}: {
  trigger: ReactNode;
  items: { label: string; onSelect: () => void }[];
}) {
  return (
    <ContextMenuPrimitive.Root>
      <ContextMenuPrimitive.Trigger asChild>{trigger}</ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content className="q-context-menu">
          {items.map((item) => (
            <ContextMenuPrimitive.Item
              key={item.label}
              className="q-context-item"
              onSelect={item.onSelect}
            >
              {item.label}
            </ContextMenuPrimitive.Item>
          ))}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  );
}

export function Toast({
  open,
  onOpenChange,
  title,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
}) {
  return (
    <ToastPrimitive.Provider swipeDirection="right">
      <ToastPrimitive.Root className="q-toast" open={open} onOpenChange={onOpenChange}>
        <ToastPrimitive.Title className="q-toast-title">{title}</ToastPrimitive.Title>
        {description && (
          <ToastPrimitive.Description className="q-toast-desc">
            {description}
          </ToastPrimitive.Description>
        )}
      </ToastPrimitive.Root>
      <ToastPrimitive.Viewport className="q-toast-viewport" />
    </ToastPrimitive.Provider>
  );
}
