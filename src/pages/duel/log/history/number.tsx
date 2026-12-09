import { defineComponent } from 'vue';
import './items.scss';

const Num  = defineComponent({
	props: {
		number : {
			type : [Number, String],
			required : true
		}
	},
	setup (props) {
		return () => <div class = 'ygopro3__history__number'>
			<b>{props.number}</b>
		</div>;
	},
});

export default Num;