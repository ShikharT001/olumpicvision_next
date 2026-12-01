'use client';

import { useMarathonModal } from '@/components/MarathonModalContext';

export default function OpenRegistrationButton({
  categoryCode = '',
  className = '',
  style = undefined,
  children,
}) {
  const { openRegistrationModal } = useMarathonModal();

  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={() => openRegistrationModal(categoryCode)}
    >
      {children}
    </button>
  );
}
