import { defineComponent, PropType } from 'vue';
import { POS } from '@/pages/duel/ygo-protocol/network';
import mainGame from '@/script/game';
import './items.scss';

const Pic  = defineComponent({
	emits : {
		click : (_ : number | string) => true
	},
	props: {
		id : {
			type : [String, Number] as PropType<string | number>,
			required : true
		},
		pos : {
			type : Number,
			default : POS.ATTACK
		}
	},
	setup (props, { emit }) {
		return () => <div class = 'ygopro3__history__pic'>
			<img
				src = {props.id ?  mainGame.get.card(props.id).pic : mainGame.back.pic}
				class = {{ 'is-defense' : !!(props.pos & POS.DEFENSE) }}
				onClick = {(e : MouseEvent) => {
					emit('click', props.id);
					e.stopPropagation();
				}}
			/>
		</div>;
	},
});

export default Pic;