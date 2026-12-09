import clientProvider from "../../../../utils/clientProvider.js";

const addAddressUpdateTagInOrder = async (payload) => {
  try {
    const { id, shop } = payload;
    const { client } = await clientProvider.offline.graphqlClient({ shop });
    const query = `mutation AddOrderTags($id: ID!, $tags: [String!]!) {
            tagsAdd(id: $id, tags: $tags) {
                node {
                id
                ... on Order {
                    tags
                }
                }
                userErrors {
                field
                message
                }
            }
        }`;
    const variables = {
      id: `gid://shopify/Order/${id}`,
      tags: ["GK_Address_Updated"],
    };
    const { data, errors, extensions } = await client.request(query, {
        variables
    });
    if(errors && errors.length > 0){
        throw new Error("Failed to add address update tag in order")
    }
  } catch (err) {
    throw new Error(
      "Failed to add address update tag in order reason -->" + err.message
    );
  }
};

export { addAddressUpdateTagInOrder };
