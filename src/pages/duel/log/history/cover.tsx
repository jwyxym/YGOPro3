import { defineComponent } from 'vue';
import mainGame from '@/script/game';
import { KEYS } from '@/script/constant';
import './items.scss';

const Pic  = defineComponent({
	setup () {
		return () => <div class = 'ygopro3__history__cover'>
			<img
				src = {mainGame.get.textures(KEYS.OTHER, KEYS.COVER) as string}
			/>
		</div>;
	},
});

export default Pic;