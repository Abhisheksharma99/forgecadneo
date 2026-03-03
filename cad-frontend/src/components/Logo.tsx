interface LogoProps {
  size?: number;
  className?: string;
}

export function Logo({ size = 16, className }: LogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      className={className}
    >
      {/* Outer hexagon ring */}
      <path
        d="M16 1.5 L28.5 8.75 L28.5 23.25 L16 30.5 L3.5 23.25 L3.5 8.75 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Inner hexagon (subtle) */}
      <path
        d="M16 5.5 L25 10.7 L25 21.3 L16 26.5 L7 21.3 L7 10.7 Z"
        stroke="currentColor"
        strokeWidth="0.6"
        strokeLinejoin="round"
        fill="none"
        opacity="0.3"
      />
      {/* Isometric cube - top face */}
      <path
        d="M16 10 L22 13.5 L16 17 L10 13.5 Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.12"
      />
      {/* Isometric cube - left face */}
      <path
        d="M10 13.5 L16 17 L16 23.5 L10 20 Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.06"
      />
      {/* Isometric cube - right face */}
      <path
        d="M22 13.5 L16 17 L16 23.5 L22 20 Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.18"
      />
    </svg>
  );
}
