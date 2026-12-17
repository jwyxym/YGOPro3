import { onMounted, onUnmounted } from 'vue';
import mainGame from '@/script/game';
import { KEYS } from '@/script/constant';
import './click.scss';

const click = () : void => {
	const reduced_motion : MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
	const layer : HTMLDivElement = document.createElement('div');
	layer.className = 'ygopro3__click';
	layer.setAttribute('aria-hidden', 'true');

	const show = (event : PointerEvent) : void => {
		if (event.button !== 0
			|| reduced_motion.matches
			|| mainGame.get.system(KEYS.SETTING_CHK_CLICK_EFFECT) === false
		)
			return;

		const burst : HTMLDivElement = document.createElement('div');
		burst.style.left = `${event.clientX}px`;
		burst.style.top = `${event.clientY}px`;
		if (event.pointerType === 'touch')
			burst.classList.add('is-touch');

		const remove = (animation : AnimationEvent) : void => {
			if (!animation.pseudoElement)
				burst.remove();
		};
		burst.addEventListener('animationend', remove);
		burst.addEventListener('animationcancel', remove);

		if (layer.childElementCount >= 16)
			layer.firstElementChild?.remove();
		layer.appendChild(burst);
	};

	onMounted(() : void => {
		document.body.appendChild(layer);
		window.addEventListener('pointerdown', show, { capture : true, passive : true });
	});
	onUnmounted(() : void => {
		window.removeEventListener('pointerdown', show, true);
		layer.remove();
	});
};

export default click;