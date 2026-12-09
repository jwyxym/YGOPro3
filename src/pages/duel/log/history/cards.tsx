import mainGame from '@/script/game';
import { defineComponent, PropType } from 'vue';
import './items.scss';

const Cards  = defineComponent({
	emits : {
		click : (_ : number | string) => true
	},
	props: {
		cards : {
			type : Array as PropType<Array<string | number>>,
			required : true
		},
		width : {
			type : Number,
			required : true
		}
	},
	setup (props, { emit }) {
		return () => <div class = 'ygopro3__history__cards'>
			{props.cards.map((i : string | number, v : number) => {
				const width : number = 50 / 1.45;
				const gap : number = props.width / props.cards.length;
				return <img
					src = {i ?  mainGame.get.card(i).pic : mainGame.back.pic}
					style = {{
						'--card-offset' : `${(width * props.cards.length > props.width ? gap : width) * v}px`
					}}
					onClick = {(e : MouseEvent) => {
						emit('click', i);
						e.stopPropagation();
					}}
				/>
			})}
		</div>;
	},
});

export default Cards;