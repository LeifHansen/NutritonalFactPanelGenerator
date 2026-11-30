// SYNTHETIC — shapes mirror the FDC API, values and IDs are invented for tests.
export const fullDetailSugar = {
  fdcId: 900001,
  description: "TEST Sugar, granulated (synthetic)",
  dataType: "SR Legacy",
  publicationDate: "4/1/2019",
  foodNutrients: [
    { nutrient: { id: 1008, number: "208", name: "Energy", unitName: "kcal" }, amount: 400 },
    { nutrient: { id: 1005, number: "205", name: "Carbohydrate, by difference", unitName: "g" }, amount: 100 },
    { nutrient: { id: 2000, number: "269", name: "Sugars, total including NLEA", unitName: "g" }, amount: 99.8 },
    { nutrient: { id: 1004, number: "204", name: "Total lipid (fat)", unitName: "g" }, amount: 0 },
    { nutrient: { id: 1003, number: "203", name: "Protein", unitName: "g" }, amount: 0 },
    { nutrient: { id: 1093, number: "307", name: "Sodium, Na", unitName: "mg" }, amount: 1 },
    { nutrient: { id: 1114, number: "328", name: "Vitamin D (D2 + D3)", unitName: "UG" }, amount: 0 },
    { nutrient: { id: 1087, number: "301", name: "Calcium, Ca", unitName: "mg" }, amount: 1 },
    { nutrient: { id: 9999, number: "999", name: "Something unmapped", unitName: "g" }, amount: 3 },
  ],
};

export const searchResultBranded = {
  fdcId: 900002,
  description: "TEST LEMONADE CONCENTRATE (synthetic)",
  dataType: "Branded",
  brandOwner: "Test Co",
  servingSize: 240,
  servingSizeUnit: "ml",
  foodNutrients: [
    { nutrientId: 1005, nutrientNumber: "205", nutrientName: "Carbohydrate, by difference", unitName: "G", value: 12.5 },
    { nutrientId: 1235, nutrientNumber: "539", nutrientName: "Sugars, added", unitName: "G", value: 11.2 },
    { nutrientId: 1093, nutrientNumber: "307", nutrientName: "Sodium, Na", unitName: "MG", value: 10 },
    { nutrientId: 1089, nutrientNumber: "303", nutrientName: "Iron, Fe", unitName: "IU", value: 4 },
  ],
};
