const palette = ["#5264ab","#a06a32","#80609c","#417795","#94607f","#867331","#645d80","#547288"];
export const categoryColor = (i:number) => `var(--review-category-${i%palette.length+1},${palette[i%palette.length]})`;
