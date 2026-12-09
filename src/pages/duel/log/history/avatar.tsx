import { defineComponent } from 'vue';
import './items.scss';

const Avatar  = defineComponent({
	props: {
		avatar : {
			type : String,
			required : true
		},
		self : {
			type : Boolean,
			required : true
		}
	},
	setup (props) {
		return () => <div class = 'ygopro3__history__avatar'>
			<div class = 'ygopro3__history__avatar__content'>
				<var-avatar
					src = {props.avatar}
					bordered = {true}
					border-color = {props.self ? 'blue' : 'red'}
					size = {70}
				/>
			</div>
		</div>;
	},
});

export default Avatar;