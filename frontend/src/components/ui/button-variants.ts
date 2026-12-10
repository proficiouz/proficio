import { cva, type VariantProps } from "class-variance-authority";

/**
 * Tugma uslublari — alohida (client bo'lmagan) modulda.
 * Shunda Server Component'lar ham `buttonVariants(...)` ni `<Link>`/`<a>` ga
 * to'g'ridan-to'g'ri qo'llay oladi (Radix Slot / asChild ishlatmasdan).
 */
export const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[transform,background-color,box-shadow,color,border-color] duration-200 ease-out motion-reduce:transition-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Asosiy amal — sahifada bittadan ortiq bo'lmasin */
        primary:
          "border-2 border-fg bg-highlight text-fg hover:bg-orange-subtle hover:shadow-[3px_3px_0_var(--fg)]",
        /** Ikkilamchi — chegarali, fonsiz */
        outline: "border-2 border-fg bg-transparent text-fg hover:bg-surface",
        /** Uchinchi darajali — faqat matn */
        ghost: "text-fg-muted hover:bg-surface-hover hover:text-fg",
        /** Buzuvchi amal (o'chirish) */
        danger: "bg-danger text-white shadow-sm shadow-danger/20 hover:opacity-90",
        /** Yumshoq brend — fon och yashil */
        subtle: "border border-fg/20 bg-brand-subtle text-brand-subtle-fg hover:bg-surface",
      },
      size: {
        // Mobilda touch uchun bir oz balandroq (kamida ~36–40px), sm dan boshlab zichroq
        sm: "h-9 px-3 text-sm sm:h-8 [&_svg]:size-4",
        md: "h-10 px-4 text-sm [&_svg]:size-4",
        lg: "h-12 px-6 text-base [&_svg]:size-5",
        icon: "size-10 [&_svg]:size-4",
        "icon-sm": "size-10 sm:size-8 [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;
