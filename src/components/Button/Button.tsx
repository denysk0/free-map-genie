import style from "./Button.module.scss";

export const Button = ({
  id,
  className,
  ref,
  disabled,
  onClick,
  type = "normal",
  children,
  ...buttonProps
}: Button.Props) => {
  return (
    <button
      className={clsx(style.btn, className)}
      id={id}
      ref={ref}
      disabled={disabled}
      onClick={onClick}
      data-type={type}
      {...buttonProps}
    >
      {children}
    </button>
  );
};

export namespace Button {
  export interface Props
    extends React.PropsWithChildren,
      Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
    ref?: React.Ref<HTMLButtonElement>;
    id?: string;
    className?: string;
    disabled?: boolean;
    type?: "normal" | "cancel" | "confirm";
  }
}
