import type {FontSizeScale} from '../types/lecture';

export interface FontScaleClasses {
  title: string;
  sectionHeading: string;
  body: string;
  bullet: string;
  meta: string;
}

export function getFontScaleClasses(scale: FontSizeScale): FontScaleClasses {
  switch (scale) {
    case 'standard':
      return {
        title: 'text-[17px] leading-[1.3]',
        sectionHeading: 'text-[13.5px] leading-[1.35]',
        body: 'text-[13px] leading-[1.6]',
        bullet: 'text-[13px] leading-[1.58]',
        meta: 'text-[11.5px] leading-[1.35]',
      };
    case 'xlarge':
      return {
        title: 'text-[21px] leading-[1.28]',
        sectionHeading: 'text-[16.5px] leading-[1.35]',
        body: 'text-[16px] leading-[1.68]',
        bullet: 'text-[15.5px] leading-[1.65]',
        meta: 'text-[12.5px] leading-[1.4]',
      };
    case 'large':
    default:
      return {
        title: 'text-[19px] leading-[1.3]',
        sectionHeading: 'text-[15px] leading-[1.35]',
        body: 'text-[14.5px] leading-[1.64]',
        bullet: 'text-[14px] leading-[1.62]',
        meta: 'text-[12px] leading-[1.38]',
      };
  }
}
