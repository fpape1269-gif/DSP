import {
  BookOpen,
  Briefcase,
  Calculator,
  Code2,
  Compass,
  FlaskConical,
  Globe,
  Languages,
  Layers,
  Leaf,
  Music,
  Palette,
} from 'lucide-react';

interface SubjectIconProps {
  icon: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}

export function SubjectIcon({ icon, color, size = 'md' }: SubjectIconProps) {
  const boxClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-xl'
        : 'w-12 h-12 rounded-xl';
  const iconClass = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-6 h-6';

  const renderGlyph = () => {
    switch (icon) {
      case 'leaf':
        return <Leaf className={iconClass} />;
      case 'globe':
        return <Globe className={iconClass} />;
      case 'briefcase':
        return <Briefcase className={iconClass} />;
      case 'layers':
        return <Layers className={iconClass} />;
      case 'calculator':
        return <Calculator className={iconClass} />;
      case 'music':
        return <Music className={iconClass} />;
      case 'flask':
        return <FlaskConical className={iconClass} />;
      case 'compass':
        return <Compass className={iconClass} />;
      case 'code':
        return <Code2 className={iconClass} />;
      case 'languages':
        return <Languages className={iconClass} />;
      case 'palette':
        return <Palette className={iconClass} />;
      default:
        return <BookOpen className={iconClass} />;
    }
  };

  return (
    <div
      className={`${boxClass} flex items-center justify-center shrink-0 transition-transform duration-200`}
      style={{
        backgroundColor: `${color}14`,
        color,
      }}
      aria-hidden="true"
    >
      {renderGlyph()}
    </div>
  );
}
