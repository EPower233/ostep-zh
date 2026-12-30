// Visually matched artwork in editions with unrelated page/image numbers.
// A row can contain a chart in one language and a different table in the
// other (e.g. OSTEP §29). Never infer matches by row, image order, sizes
// or matching figure numbers. This map grants permission to display both
// versions in one frame, never to discard either source.
export const reviewedPlates = new Map()
function chapter(slug, dir, pairs) {
  for (const [zh, en] of pairs) {
    const key = slug + '/figures/zh/' + dir + '/' + zh
    if (reviewedPlates.has(key)) throw new Error('Duplicate plate: ' + key)
    reviewedPlates.set(key, '/figures/en/' + dir + '/' + en)
  }
}

chapter('cod-riscv-zh', 'appA', [
  ['loc_page_807_image_14.svg', 'page_807_image_14.svg'],
  ['loc_page_807_image_16.svg', 'page_807_image_16.svg'],
  ['loc_page_809_image_2.svg', 'page_809_image_2.svg'],
  ['loc_page_818_image_8.svg', 'page_818_image_8.svg'],
  ['loc_page_826_image_2.svg', 'page_826_image_2.svg'],
  ['loc_page_826_image_4.svg', 'page_826_image_4.svg'],
  ['loc_page_827_image_7.svg', 'page_827_image_7.svg'],
  ['loc_page_828_image_3.svg', 'page_828_image_3.svg'],
  ['loc_page_829_image_0.svg', 'page_829_image_0.svg'],
  ['loc_page_829_image_2.svg', 'page_829_image_2.svg'],
  ['loc_page_831_image_2.svg', 'page_831_image_2.svg'],
  ['loc_page_832_image_2.svg', 'page_832_image_2.svg'],
  ['loc_page_832_image_3.svg', 'page_832_image_3.svg'],
  ['loc_page_833_image_2.svg', 'page_833_image_2.svg'],
  ['loc_page_834_image_2.svg', 'page_834_image_2.svg'],
  ['loc_page_835_image_2.svg', 'page_835_image_2.svg'],
  ['loc_page_846_image_5.svg', 'page_846_image_5.svg'],
  ['loc_page_847_image_4.svg', 'page_847_image_4.svg'],
  ['loc_page_848_image_3.svg', 'page_848_image_3.svg'],
  ['loc_page_848_image_9.svg', 'page_848_image_9.svg'],
  ['loc_page_850_image_5.svg', 'page_850_image_5.svg'],
  ['loc_page_850_image_7.svg', 'page_850_image_7.svg'],
  ['loc_page_851_image_2.svg', 'page_851_image_2.svg'],
  ['loc_page_851_image_4.svg', 'page_851_image_4.svg'],
  ['loc_page_852_image_2.svg', 'page_852_image_2.svg'],
  ['loc_page_853_image_2.svg', 'page_853_image_2.svg'],
  ['loc_page_853_image_4.svg', 'page_853_image_4.svg'],
  ['loc_page_854_image_2.svg', 'page_854_image_2.svg'],
  ['loc_page_856_image_13.svg', 'page_856_image_13.svg'],
  ['loc_page_858_image_2.svg', 'page_858_image_2.svg'],
  ['loc_page_859_image_2.svg', 'page_859_image_2.svg'],
  ['loc_page_862_image_2.svg', 'page_862_image_2.svg'],
  ['loc_page_862_image_4.svg', 'page_862_image_4.svg'],
  ['loc_page_866_image_2.svg', 'page_866_image_2.svg'],
  ['loc_page_868_image_2.svg', 'page_868_image_2.svg'],
  ['loc_page_869_image_2.svg', 'page_869_image_2.svg'],
  ['loc_page_871_image_10.svg', 'page_871_image_10.svg'],
  ['loc_page_872_image_8.svg', 'page_872_image_8.svg'],
  ['loc_page_873_image_4.svg', 'page_873_image_4.svg'],
  ['loc_page_873_image_6.svg', 'page_873_image_6.svg'],
  ['loc_page_874_image_6.svg', 'page_874_image_6.svg'],
  ['loc_page_875_image_7.svg', 'page_875_image_7.svg'],
  ['page_447_image_2.svg', 'page_808_image_7.svg'],
  ['page_454_image_4.svg', 'page_818_image_0.svg'],
  ['page_469_image_3.svg', 'page_840_image_2.svg'],
  ['page_470_image_7.svg', 'page_841_image_2.svg'],
  ['page_471_image_4.svg', 'page_842_image_2.svg'],
  ['page_497_image_7.svg', 'page_881_image_2.svg'],
  ['page_499_image_2.svg', 'page_883_image_2.svg']
])
chapter('cod-riscv-zh', 'ch01', [
  ['page_22_chart_3.svg', 'page_28_chart_2.svg'],
  ['page_26_image_11.svg', 'page_34_image_14.svg'],
  ['page_28_image_3.svg', 'page_36_image_3.svg'],
  ['page_29_image_8.svg', 'page_38_image_5.svg'],
  ['page_30_image_11.svg', 'page_39_image_12.svg'],
  ['page_30_image_12.svg', 'page_39_chart_13.svg'],
  ['page_31_image_5.jpg', 'page_40_image_8.jpg'],
  ['page_32_image_2.jpg', 'page_41_image_5.jpg'],
  ['page_32_image_4.jpg', 'page_43_image_5.jpg'],
  ['page_35_chart_11.svg', 'page_47_chart_2.svg'],
  ['page_36_image_15.svg', 'page_47_image_8.svg'],
  ['page_37_image_2.jpg', 'page_48_image_6.jpg'],
  ['page_46_chart_10.svg', 'page_61_chart_10.svg'],
  ['page_48_image_8.svg', 'page_65_chart_2.svg'],
  ['page_53_chart_9.svg', 'page_71_chart_3.svg'],
  ['page_58_chart_6.svg', 'page_91_chart_8.svg']
])
chapter('cod-riscv-zh', 'ch02', [
  ['loc_page_109_image_13.svg', 'page_109_image_13.svg'],
  ['loc_page_142_image_12.svg', 'page_142_image_12.svg'],
  ['loc_page_160_image_5.svg', 'page_160_image_5.svg'],
  ['loc_page_160_image_7.svg', 'page_160_image_7.svg'],
  ['loc_page_174_image_8.svg', 'page_174_image_8.svg'],
  ['page_103_image_17.svg', 'page_160_image_9.svg'],
  ['page_108_image_4.svg', 'page_166_image_8.svg'],
  ['page_113_image_8.svg', 'page_173_image_3.svg'],
  ['page_124_image_5.svg', 'page_214_image_2.svg'],
  ['page_130_image_2.svg', 'page_222_chart_2.svg'],
  ['page_137_chart_9.svg', 'page_232_chart_2.svg'],
  ['page_64_image_3.svg', 'page_102_image_2.svg'],
  ['page_70_image_7.svg', 'page_111_image_7.svg'],
  ['page_79_image_3.svg', 'page_124_image_7.svg'],
  ['page_79_image_5.svg', 'page_124_image_10.svg'],
  ['page_82_image_0.svg', 'page_129_image_8.svg'],
  ['page_86_image_4.svg', 'page_135_image_3.svg'],
  ['page_94_image_2.svg', 'page_146_image_2.svg'],
  ['page_95_image_3.svg', 'page_147_image_2.svg']
])
chapter('cod-riscv-zh', 'ch03', [
  ['loc_page_269_image_2.svg', 'page_269_image_2.svg'],
  ['page_148_image_3.svg', 'page_259_image_2.svg'],
  ['page_149_image_7.svg', 'page_261_image_2.svg'],
  ['page_152_image_3.svg', 'page_265_image_2.svg'],
  ['page_152_image_7.svg', 'page_266_image_3.svg'],
  ['page_153_image_3.svg', 'page_267_image_3.svg'],
  ['page_156_image_5.svg', 'page_271_image_2.svg'],
  ['page_156_image_7.svg', 'page_272_image_2.svg'],
  ['page_157_image_7.svg', 'page_274_image_2.svg'],
  ['page_167_image_11.svg', 'page_287_image_2.svg'],
  ['page_168_image_2.svg', 'page_289_image_2.svg'],
  ['page_170_image_2.svg', 'page_291_image_2.svg'],
  ['page_183_image_3.jpg', 'page_310_image_2.jpg']
])
chapter('cod-riscv-zh', 'ch04', [
  ['loc_page_352_image_3.svg', 'page_352_image_3.svg'],
  ['loc_page_386_image_2.svg', 'page_386_image_2.svg'],
  ['loc_page_390_image_2.svg', 'page_390_image_2.svg'],
  ['loc_page_393_image_10.svg', 'page_393_image_10.svg'],
  ['loc_page_401_image_2.svg', 'page_401_image_2.svg'],
  ['loc_page_405_image_3.svg', 'page_405_image_3.svg'],
  ['loc_page_408_image_2.svg', 'page_408_image_2.svg'],
  ['loc_page_418_image_2.svg', 'page_418_image_2.svg'],
  ['loc_page_429_image_2.svg', 'page_429_image_2.svg'],
  ['page_191_image_2.svg', 'page_333_image_9.svg'],
  ['page_193_image_2.svg', 'page_336_image_4.svg'],
  ['page_194_image_2.svg', 'page_337_image_4.svg'],
  ['page_196_image_3.svg', 'page_339_image_8.svg'],
  ['page_196_image_9.svg', 'page_340_image_10.svg'],
  ['page_197_image_9.svg', 'page_342_image_2.svg'],
  ['page_198_image_2.svg', 'page_343_image_2.svg'],
  ['page_198_image_5.svg', 'page_343_image_4.svg'],
  ['page_199_image_6.svg', 'page_345_image_2.svg'],
  ['page_200_image_8.svg', 'page_346_image_2.svg'],
  ['page_201_image_10.svg', 'page_347_image_6.svg'],
  ['page_202_image_2.svg', 'page_348_image_3.svg'],
  ['page_206_image_4.svg', 'page_353_image_7.svg'],
  ['page_207_image_4.svg', 'page_355_image_2.svg'],
  ['page_208_image_6.svg', 'page_357_image_2.svg'],
  ['page_210_image_2.svg', 'page_358_image_4.svg'],
  ['page_210_image_4.svg', 'page_359_image_7.svg'],
  ['page_214_image_3.svg', 'page_384_image_2.svg'],
  ['page_218_image_3.svg', 'page_389_image_9.svg'],
  ['page_219_image_2.svg', 'page_390_image_4.svg'],
  ['page_224_image_2.svg', 'page_397_image_2.svg'],
  ['page_224_image_4.svg', 'page_398_image_6.svg'],
  ['page_225_image_5.svg', 'page_399_image_6.svg'],
  ['page_228_image_3.svg', 'page_403_image_3.svg'],
  ['page_229_image_4.svg', 'page_404_image_2.svg'],
  ['page_230_image_3.svg', 'page_405_image_2.svg'],
  ['page_231_image_4.svg', 'page_406_image_6.svg'],
  ['page_231_image_6.svg', 'page_407_image_5.svg'],
  ['page_233_image_4.svg', 'page_409_image_3.svg'],
  ['page_234_image_12.svg', 'page_410_image_8.svg'],
  ['page_236_image_11.svg', 'page_413_image_2.svg'],
  ['page_237_image_2.svg', 'page_414_image_2.svg'],
  ['page_238_image_3.svg', 'page_416_image_3.svg'],
  ['page_240_image_4.svg', 'page_417_image_7.svg'],
  ['page_241_image_2.svg', 'page_418_image_4.svg'],
  ['page_243_image_1.svg', 'page_421_image_2.svg'],
  ['page_244_image_2.svg', 'page_422_image_2.svg'],
  ['page_244_image_4.svg', 'page_423_image_2.svg'],
  ['page_246_image_2.svg', 'page_424_image_3.svg'],
  ['page_246_image_4.svg', 'page_425_image_2.svg'],
  ['page_247_image_6.svg', 'page_428_image_3.svg'],
  ['page_251_image_1.svg', 'page_432_image_3.svg'],
  ['page_252_image_5.svg', 'page_433_image_5.svg'],
  ['page_255_image_2.svg', 'page_437_image_2.svg'],
  ['page_256_image_2.svg', 'page_438_image_2.svg'],
  ['page_261_image_3.svg', 'page_444_image_2.svg'],
  ['page_264_image_6.svg', 'page_448_image_5.svg'],
  ['page_268_image_5.svg', 'page_454_image_2.svg'],
  ['page_269_chart_7.svg', 'page_455_chart_2.svg'],
  ['page_269_chart_9.svg', 'page_456_chart_2.svg'],
  ['page_270_chart_8.svg', 'page_457_chart_2.svg'],
  ['page_272_image_2.svg', 'page_459_image_2.svg'],
  ['page_274_chart_3.svg', 'page_461_chart_2.svg'],
  ['page_274_chart_5.svg', 'page_462_chart_3.svg'],
  ['page_280_image_18.svg', 'page_360_image_5.svg']
])
chapter('cod-riscv-zh', 'ch05', [
  ['loc_page_563_chart_10.svg', 'page_563_chart_10.svg'],
  ['loc_page_565_chart_4.svg', 'page_565_chart_4.svg'],
  ['loc_page_582_image_5.svg', 'page_582_image_5.svg'],
  ['loc_page_583_image_6.svg', 'page_583_image_6.svg'],
  ['page_289_image_2.svg', 'page_523_image_2.svg'],
  ['page_290_image_13.svg', 'page_525_image_2.svg'],
  ['page_291_image_5.svg', 'page_526_image_6.svg'],
  ['page_292_image_6.svg', 'page_528_image_2.svg'],
  ['page_294_image_2.svg', 'page_530_image_2.svg'],
  ['page_295_image_11.jpg', 'page_532_image_2.jpg'],
  ['page_297_chart_9.svg', 'page_535_chart_2.svg'],
  ['page_298_chart_5.svg', 'page_536_chart_2.svg'],
  ['page_301_image_8.svg', 'page_539_image_2.svg'],
  ['page_303_chart_4.svg', 'page_542_chart_2.svg'],
  ['page_306_image_5.svg', 'page_546_image_2.svg'],
  ['page_311_image_6.svg', 'page_553_image_9.svg'],
  ['page_312_image_2.svg', 'page_554_image_0.svg'],
  ['page_315_image_2.svg', 'page_558_image_2.svg'],
  ['page_318_chart_2.svg', 'page_562_chart_2.svg'],
  ['page_318_chart_4.svg', 'page_562_chart_3.svg'],
  ['page_318_chart_5.svg', 'page_562_chart_4.svg'],
  ['page_330_image_4.svg', 'page_578_image_2.svg'],
  ['page_330_image_8.svg', 'page_579_image_2.svg'],
  ['page_335_image_4.svg', 'page_584_image_6.svg'],
  ['page_336_image_8.svg', 'page_588_image_3.svg'],
  ['page_338_image_3.svg', 'page_590_image_3.svg'],
  ['page_339_image_2.svg', 'page_591_image_2.svg'],
  ['page_346_chart_5.svg', 'page_601_chart_6.svg'],
  ['page_349_chart_4.svg', 'page_605_chart_5.svg'],
  ['page_352_image_2.svg', 'page_609_image_2.svg'],
  ['page_353_image_2.svg', 'page_610_image_6.svg'],
  ['page_359_chart_11.svg', 'page_642_chart_8.svg'],
  ['page_360_chart_3.svg', 'page_643_chart_6.svg'],
  ['page_360_chart_7.svg', 'page_644_chart_0.svg'],
  ['page_361_chart_2.svg', 'page_644_chart_2.svg'],
  ['page_363_chart_2.svg', 'page_647_chart_5.svg'],
  ['page_365_image_8.svg', 'page_651_image_2.svg']
])
chapter('cod-riscv-zh', 'ch06', [
  ['loc_page_708_image_2.svg', 'page_708_image_2.svg'],
  ['loc_page_711_image_6.svg', 'page_711_image_6.svg'],
  ['loc_page_755_chart_2.svg', 'page_755_chart_2.svg'],
  ['loc_page_755_chart_3.svg', 'page_755_chart_3.svg'],
  ['page_392_image_4.svg', 'page_709_image_2.svg'],
  ['page_395_chart_6.svg', 'page_712_chart_9.svg'],
  ['page_396_image_9.svg', 'page_714_image_8.svg'],
  ['page_397_image_12.svg', 'page_715_image_9.svg'],
  ['page_401_image_2.svg', 'page_720_image_6.svg'],
  ['page_402_image_2.svg', 'page_722_image_2.svg'],
  ['page_406_image_3.svg', 'page_727_image_4.svg'],
  ['page_407_image_12.svg', 'page_729_image_2.svg'],
  ['page_411_image_4.svg', 'page_734_image_4.svg'],
  ['page_412_image_11.svg', 'page_736_image_2.svg'],
  ['page_412_image_2.svg', 'page_735_image_4.svg'],
  ['page_416_image_8.svg', 'page_750_image_2.svg'],
  ['page_417_chart_2.svg', 'page_751_chart_2.svg'],
  ['page_418_chart_7.svg', 'page_752_chart_8.svg'],
  ['page_420_chart_2.svg', 'page_756_chart_2.svg'],
  ['page_423_image_4.svg', 'page_759_image_2.svg'],
  ['page_423_image_7.jpg', 'page_760_image_2.jpg'],
  ['page_423_image_8.jpg', 'page_760_image_3.jpg'],
  ['page_424_chart_2.svg', 'page_761_chart_2.svg'],
  ['page_426_chart_3.svg', 'page_763_chart_2.svg'],
  ['page_426_chart_5.svg', 'page_764_chart_2.svg'],
  ['page_428_chart_4.svg', 'page_767_chart_0.svg'],
  ['page_429_chart_5.svg', 'page_767_chart_2.svg']
])
chapter('ostep-zh', 'cpu-intro', [
  ['p3-7.svg', 'p4-2.svg'],
  ['p4-12.svg', 'p6-1.svg']
])
chapter('ostep-zh', 'cpu-sched-lottery', [
  ['lottery-list.svg', 'lottery-list.svg'],
  ['p4-8.svg', 'p5-2.svg']
])
chapter('ostep-zh', 'cpu-sched-mlfq', [
  ['p2-10.svg', 'p3-2.svg'],
  ['p2-16.svg', 'p4-2.svg'],
  ['p4-14.svg', 'p7-2.svg'],
  ['p5-9.svg', 'p8-2.svg'],
  ['p6-7.svg', 'p9-2.svg']
])
chapter('ostep-zh', 'cpu-sched-multi', [
  ['mq-sched-balanced.svg', 'mq-sched-balanced.svg'],
  ['mq-sched-imbalanced.svg', 'mq-sched-imbalanced.svg'],
  ['mq-sched-migrated.svg', 'mq-sched-migrated.svg'],
  ['mq-sqms-queue.svg', 'mq-sqms-queue.svg'],
  ['p2-10.svg', 'p3-2.svg'],
  ['p2-9.svg', 'p2-2.svg']
])
chapter('ostep-zh', 'cpu-sched', [
  ['p3-3.svg', 'p3-5.svg'],
  ['p3-4.svg', 'p3-10.svg'],
  ['p4-12.svg', 'p6-2.svg'],
  ['p4-6.svg', 'p4-8.svg'],
  ['p4-7.svg', 'p5-8.svg'],
  ['p5-11.svg', 'p7-2.svg'],
  ['p5-12.svg', 'p7-3.svg'],
  ['p7-10.svg', 'p10-2.svg'],
  ['p7-11.svg', 'p10-3.svg']
])
chapter('ostep-zh', 'dist-intro', [
  ['p5-7.svg', 'p7-2.svg']
])
chapter('ostep-zh', 'dist-nfs', [
  ['p1-5.svg', 'p1-4.svg'],
  ['p2-4.svg', 'p2-8.svg'],
  ['p7-8.svg', 'p10-14.svg'],
  ['p9-5.svg', 'p12-2.svg']
])
chapter('ostep-zh', 'file-devices', [
  ['dev-stack.svg', 'p9-2.svg'],
  ['p1-7.svg', 'p2-2.svg'],
  ['p6-8.svg', 'p4-1.svg']
])
chapter('ostep-zh', 'file-disks', [
  ['disks-37-7.svg', 'p10-2.svg'],
  ['p2-10.svg', 'p2-2.svg'],
  ['p2-11.svg', 'p3-2.svg'],
  ['p3-7.svg', 'p4-2.svg'],
  ['p4-7.svg', 'p5-2.svg'],
  ['p9-11.svg', 'p12-9.svg']
])
chapter('ostep-zh', 'file-ffs', [
  ['ffs-groups.svg', 'ffs-groups.svg'],
  ['p4-11.svg', 'p7-3.svg'],
  ['p6-15.svg', 'p11-3.svg'],
  ['p6-8.svg', 'p10-3.svg']
])
chapter('ostep-zh', 'file-integrity', [
  ['int-disk-csum-interleaved.svg', 'int-disk-csum-interleaved.svg'],
  ['int-disk-csum-packed.svg', 'int-disk-csum-packed.svg'],
  ['int-disk-physid.svg', 'int-disk-physid.svg'],
  ['int-disk-raw.svg', 'int-disk-raw.svg']
])
chapter('ostep-zh', 'file-intro', [
  ['p2-4.svg', 'p2-2.svg']
])
chapter('ostep-zh', 'file-journaling', [
  ['jnl-ext2.svg', 'jnl-ext2.svg'],
  ['jnl-ext3.svg', 'jnl-ext3.svg'],
  ['jnl-final-disk.svg', 'jnl-final-disk.svg'],
  ['jnl-init-disk.svg', 'jnl-init-disk.svg'],
  ['jnl-meta-tx.svg', 'jnl-meta-tx.svg'],
  ['jnl-reuse1.svg', 'jnl-reuse1.svg'],
  ['jnl-reuse2.svg', 'jnl-reuse2.svg'],
  ['jnl-tx-basic.svg', 'jnl-tx-basic.svg'],
  ['jnl-tx-full.svg', 'jnl-tx-full.svg'],
  ['jnl-tx-garbage.svg', 'jnl-tx-garbage.svg'],
  ['jnl-tx-write1.svg', 'jnl-tx-write1.svg'],
  ['jnl-tx-write2.svg', 'jnl-tx-write2.svg'],
  ['p10-3.svg', 'p10-3.svg']
])
chapter('ostep-zh', 'file-lfs', [
  ['lfs-buffer.svg', 'lfs-buffer.svg'],
  ['lfs-cr.svg', 'lfs-cr.svg'],
  ['lfs-dir.svg', 'lfs-dir.svg'],
  ['lfs-gc-append.svg', 'lfs-gc-append.svg'],
  ['lfs-gc-overwrite.svg', 'lfs-gc-overwrite.svg'],
  ['lfs-imap.svg', 'lfs-imap.svg'],
  ['lfs-liveness.svg', 'lfs-liveness.svg'],
  ['lfs-write-d.svg', 'lfs-write-d.svg'],
  ['lfs-write-di.svg', 'lfs-write-di.svg']
])
chapter('ostep-zh', 'threads-bugs', [
  ['p5-4.svg', 'p6-2.svg']
])
chapter('ostep-zh', 'threads-intro', [
  ['p1-6.svg', 'p2-2.svg']
])
chapter('ostep-zh', 'threads-locks-usage', [
  ['lock-counter-perf.svg', 'p6-2.svg'],
  ['p10-5.svg', 'p13-2.svg'],
  ['p4-6.svg', 'p6-3.svg']
])
chapter('ostep-zh', 'threads-sema', [
  ['p11-12.svg', 'p14-2.svg']
])
chapter('ostep-zh', 'vm-beyondphys-policy', [
  ['p11-3.svg', 'p13-2.svg'],
  ['p5-9.svg', 'p6-43.svg'],
  ['p8-3.svg', 'p9-2.svg'],
  ['p8-5.svg', 'p10-2.svg'],
  ['p9-5.svg', 'p11-2.svg']
])
chapter('ostep-zh', 'vm-beyondphys', [
  ['p2-7.svg', 'p3-2.svg']
])
chapter('ostep-zh', 'vm-complete', [
  ['p3-3.svg', 'p4-2.svg']
])
chapter('ostep-zh', 'vm-freespace', [
  ['fs-fit-1.svg', 'fs-fit-1.svg'],
  ['fs-fit-2.svg', 'fs-fit-2.svg'],
  ['fs-fit-3.svg', 'fs-fit-3.svg'],
  ['fs-list-1.svg', 'fs-list-1.svg'],
  ['fs-list-2.svg', 'fs-list-2.svg'],
  ['fs-list-3.svg', 'fs-list-3.svg'],
  ['fs-list-4.svg', 'fs-list-4.svg'],
  ['p10-9.svg', 'p15-2.svg'],
  ['p4-8.svg', 'p5-3.svg'],
  ['p4-9.svg', 'p5-1.svg'],
  ['p5-10.svg', 'p7-2.svg'],
  ['p5-9.svg', 'p7-3.svg'],
  ['p6-5.svg', 'p8-2.svg'],
  ['p6-6.svg', 'p9-2.svg'],
  ['p7-3.svg', 'p10-2.svg']
])
chapter('ostep-zh', 'vm-intro', [
  ['p1-7.svg', 'p2-2.svg'],
  ['p2-12.svg', 'p4-2.svg'],
  ['p2-7.svg', 'p3-2.svg']
])
chapter('ostep-zh', 'vm-mechanism', [
  ['p3-7.svg', 'p4-2.svg'],
  ['p3-8.svg', 'p5-2.svg']
])
chapter('ostep-zh', 'vm-paging', [
  ['p2-4.svg', 'p2-5.svg'],
  ['p2-5.svg', 'p2-2.svg'],
  ['p3-13.svg', 'p4-11.svg'],
  ['p4-5.svg', 'p5-2.svg'],
  ['p8-4.svg', 'p11-2.svg'],
  ['paging-010101.svg', 'paging-010101.svg'],
  ['paging-va-plain.svg', 'paging-va-plain.svg'],
  ['paging-va-vpn.svg', 'p3-12.svg'],
  ['paging-x86-pte.svg', 'paging-x86-pte.svg']
])
chapter('ostep-zh', 'vm-segmentation', [
  ['p2-3.svg', 'p2-2.svg'],
  ['p2-4.svg', 'p3-2.svg'],
  ['p6-5.svg', 'p8-2.svg'],
  ['seg-bits.svg', 'seg-bits.svg']
])
chapter('ostep-zh', 'vm-smalltables', [
  ['p2-7.svg', 'p3-2.svg'],
  ['p5-3.svg', 'p6-2.svg'],
  ['p6-10.svg', 'p8-2.svg'],
  ['p6-12.svg', 'p8-6.svg'],
  ['p6-15.svg', 'p9-3.svg'],
  ['st-2level.svg', 'st-2level.svg'],
  ['st-3level.svg', 'st-3level.svg'],
  ['st-seg-bits.svg', 'st-seg-bits.svg']
])
chapter('ostep-zh', 'vm-tlbs', [
  ['p12-6.svg', 'p15-23.svg'],
  ['p2-8.svg', 'p4-2.svg'],
  ['tlb-mips-entry.svg', 'tlb-mips-entry.svg']
])
chapter('ostep-zh', 'vmm-intro', [
  ['vmm-mem-map.svg', 'vmm-mem-map.svg']
])
