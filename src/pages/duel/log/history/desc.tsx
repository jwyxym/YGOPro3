import { defineComponent } from 'vue';
import './items.scss';

const Desc  = defineComponent({
	props: {
		desc : {
			type : String,
			required : true
		},
		position : {
			type : Boolean,
			default : false
		}
	},
	setup (props) {
		return () => <div class = {['ygopro3__history__desc', { 'is-start' : props.position }]}>
			<b>{props.desc}</b>
		</div>;
	},
});

export default Desc;