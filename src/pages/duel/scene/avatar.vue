<template>
	<div
		class = 'avatar'
		:class = "{
			'avatar__oppo' : index,
			'avatar__self' : !index
		}"
		@mouseenter = 'page.desc = true'
		@mouseleave = 'page.desc = false'
		@touchstart = 'page.desc = true'
		@touchend = 'page.desc = false'
	>
		<var-avatar
			:src = 'mainGame.get.avatar(index)'
			:bordered = 'true'
			:border-color = "index ? 'red' : 'blue'"
		/>
		<div class = 'font-lp'>
			<var-count-to
				:from = 'lp.from'
				:to = 'lp.to'
				:duration = '300'
			/>
			<var-countdown
				v-show = 'time_limited'
				:auto-start = 'false'
				:time = 'time'
				format = 'ss'
				ref = 'countdown'
			/>
		</div>
		<div>
			<strong>{{ name }}</strong>
		</div>
		<transition name = 'opacity'>
			<div v-show = 'page.desc'>
				<span
					v-for = 'i in desc'
				>
					*&nbsp;{{ mainGame.get.desc(i) }}
				</span>
			</div>
		</transition>
	</div>
</template>
<script setup lang = 'ts'>
	import { reactive, watch, useTemplateRef } from 'vue';
	import mainGame from '@/script/game';
	import connect from '@/pages/duel/connect';

	const countdown = useTemplateRef('countdown');
	const lp = reactive({
		from : 0,
		to : 0
	});

	const page = reactive({
		desc : false
	});

	const props = defineProps<{
		lp : number;
		name : string;
		time : number;
		time_limited : boolean;
		time_on : boolean;
		index : 0 | 1;
		desc : Array<number>
	}>();

	watch(() => { return props.lp; }, (n : number, previous : number | undefined) : void => {
		lp.from = connect.replaying ? n : previous ?? n;
		lp.to = n;
	}, { immediate : true });

	watch([() => props.time_on, () => props.time, () => countdown.value], ([running]) => {
		if (!countdown.value) return;
		running ? countdown.value.start() : countdown.value.pause();
	}, { immediate : true, flush : 'post' });

</script>
<style scoped lang = 'scss'>
	.avatar {
		color: white;
		display: flex;
		flex-wrap: wrap;
		width: 250px;
		height: 60px;
		z-index: 10;
		[media = 'mobile'] & {
			transform-origin: left top;
		}
		.var-avatar {
			transform: translateY(5px);
			width: 50px;
			height: 50px;
		}
		> div:nth-child(2) {
			width: calc(100% - 50px);
			height: 100%;
			white-space: nowrap;
			display: flex;
			flex-direction: column;
			align-items: center;
			--count-to-text-color: white !important;
			--countdown-text-color: white !important;
		}
		> div:nth-child(3) {
			width: 100%;
			height: 35px;
			display: flex;
			font-size: 18px;
		}
		> div:last-child {
			position: absolute;
			display: flex;
			flex-direction: column;
		}
	}
	.avatar__self {
		background: linear-gradient(to right, blue, transparent);
		> div:nth-child(3) {
			background: linear-gradient(to right, black, transparent);
		}
		> div:last-child {
			bottom: calc(100% + 10px);
		}
	}
	.avatar__oppo {
		background: linear-gradient(to left, red, transparent);
		flex-direction: row-reverse;
		> div:nth-child(3) {
			background: linear-gradient(to left, black, transparent);
			flex-direction: row-reverse;
		}
		> div:last-child {
			top: calc(100% + 10px);
		}
	}
	.opacity {
		&-enter-active,
		&-leave-active {
			transition: opacity 0.2s ease;
		}

		&-enter-from,
		&-leave-to {
			opacity: 0;
		}

		&-enter-to,
		&-leave-from {
			opacity: 1;
		}
	}
</style>