<template>
	<div class = 'lp font-lp'>
		<div :class = "{ 'lp__opponent' : index === 1 }">
			<strong
				v-if = 'value'
				:key = 'id'
				:class = "{ 'lp__recover' : value > 0 }"
				@animationend = "emit('end', id)"
			>
				{{ value > 0 ? '+' : '' }}{{ value }}
			</strong>
		</div>
	</div>
</template>
<script setup lang = 'ts'>
	defineProps<{
		value : number;
		id : number;
		index : 0 | 1;
	}>();
	const emit = defineEmits<{
		end : [id : number];
	}>();
</script>
<style scoped lang = 'scss'>
	.lp {
		position: absolute;
		inset: 0;
		z-index: 20;
		pointer-events: none;
		> div {
			position: absolute;
			left: 50%;
			top: 78%;
			transform: translate(-50%, -50%);
		}
		> .lp__opponent {
			top: 22%;
		}
		strong {
			display: block;
			color: #ff4545;
			font-size: 48px;
			font-weight: 900;
			white-space: nowrap;
			text-shadow: 0 2px 4px black, 0 0 12px black;
			opacity: 0;
			animation: lp 0.9s ease-out forwards;
		}
		.lp__recover {
			color: #31ff61;
		}
	}
	@keyframes lp {
		0% {
			opacity: 0;
			transform: translateY(15px) scale(0.8);
		}
		20% {
			opacity: 1;
			transform: translateY(0) scale(1.1);
		}
		65% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translateY(-35px) scale(1);
		}
	}
</style>