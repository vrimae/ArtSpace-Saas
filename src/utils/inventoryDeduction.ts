import type { ExtraItem, InventoryItem, Product, ProductRecipe } from '../types';

export interface DeductibleCartItem {
  quantity: number;
  extras?: ExtraItem[];
  product?: Pick<Product, 'id' | 'name' | 'recipes'>;
}

export interface InventoryDeductionResult {
  inventoryId: string;
  name: string;
  previousQuantity: number;
  deductedQuantity: number;
  newQuantity: number;
  newTotalPrice: number;
}

/**
 * Pure calculation for inventory stock deduction after a POS sale.
 * Priority: linked product recipes -> explicit extras -> exact finished-good inventory name match.
 */
export function calculateInventoryDeductions(
  cartItems: DeductibleCartItem[],
  currentInventory: InventoryItem[],
  recipesMap: Record<string, ProductRecipe[]> = {}
): InventoryDeductionResult[] {
  const usageById: Record<string, number> = {};

  for (const item of cartItems) {
    const qty = Number(item.quantity) || 0;
    if (qty <= 0) continue;

    let deductedViaRecipeOrExtra = false;
    const productRecipes =
      (item.product?.recipes && item.product.recipes.length > 0 ? item.product.recipes : undefined) ||
      (item.product?.id ? recipesMap[item.product.id] : undefined);

    if (productRecipes && Array.isArray(productRecipes) && productRecipes.length > 0) {
      for (const recipe of productRecipes) {
        if (!recipe?.inventoryId) continue;
        usageById[recipe.inventoryId] = (usageById[recipe.inventoryId] || 0) + Number(recipe.quantity || 0) * qty;
        deductedViaRecipeOrExtra = true;
      }
    }

    if (item.extras && Array.isArray(item.extras) && item.extras.length > 0) {
      for (const extra of item.extras) {
        if (!extra?.inventoryId) continue;
        usageById[extra.inventoryId] = (usageById[extra.inventoryId] || 0) + Number(extra.quantity || 0) * qty;
        deductedViaRecipeOrExtra = true;
      }
    }

    // Fallback for finished products tracked directly in Inventory by matching name
    if (!deductedViaRecipeOrExtra && item.product?.name) {
      const normalizedProdName = item.product.name.trim().toLowerCase();
      const directInv = currentInventory.find(
        (inv) => inv.name.trim().toLowerCase() === normalizedProdName
      );
      if (directInv) {
        usageById[directInv.id] = (usageById[directInv.id] || 0) + qty;
      }
    }
  }

  const results: InventoryDeductionResult[] = [];
  for (const inv of currentInventory) {
    const used = usageById[inv.id];
    if (!used || used <= 0) continue;
    const prevQty = Number(inv.quantity) || 0;
    const newQty = Math.max(0, prevQty - used);
    results.push({
      inventoryId: inv.id,
      name: inv.name,
      previousQuantity: prevQty,
      deductedQuantity: used,
      newQuantity: newQty,
      newTotalPrice: newQty * (Number(inv.unitPrice) || 0),
    });
  }

  return results;
}
