import React from 'react';
import { PALETTES, useTheme } from '@/app/providers/ThemeProvider';

export const PalettePicker: React.FC = () => {
  const { palette, setPalette } = useTheme();
  return (
    <div className="sci-palettes" role="group" aria-label="انتخاب تم">
      {PALETTES.map((p) => (
        <button key={p.id} type="button" aria-pressed={palette === p.id} onClick={() => setPalette(p.id)}>
          <i style={{ background: p.color }} />
          {p.name}
        </button>
      ))}
    </div>
  );
};
