import LogoOnDark from '~/com/assets/brand/logo-on-dark.svg?url';
import LogoOnLight from '~/com/assets/brand/logo-on-light.svg?url';

export interface BrandLogoProps {
	class?: string;
}

/** The full logo, for the current colour mode. Decorative: show it next to the app's name. */
const BrandLogo = (props: BrandLogoProps) => {
	return (
		<div class={props.class}>
			<img src={LogoOnLight} alt="" width={595} height={96} class="h-auto w-full dark:hidden" />
			<img src={LogoOnDark} alt="" width={595} height={96} class="hidden h-auto w-full dark:block" />
		</div>
	);
};

export default BrandLogo;
